import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import {
  CAPTURE_SCHEMA_VERSION,
  compileCaptureBatch,
  importCaptureId,
  isServiceAccountIdentity,
  matchesCaptureScope,
  runCaptureCli,
  sendCaptureBatch,
  verifyCaptureDestination,
} from "./capture.mjs";

const makeReceipt = (graph, captureId, state) => ({
  schemaVersion: CAPTURE_SCHEMA_VERSION,
  issuer: "service",
  captureId,
  target: { connectionId: graph },
  items: [{ itemId: "item-1", state }],
});

describe("import/capture.mjs", () => {
  it("compiles sample-import.jsonl accurately with deterministic captureIds and counts-only output", () => {
    const fixtureText = readFileSync(
      new URL("./fixtures/sample-import.jsonl", import.meta.url),
      "utf8",
    );
    const compiled = compileCaptureBatch(fixtureText, "acme/streams-examples-import");
    expect(compiled.summary.mode).toBe("dry-run");
    expect(compiled.summary.linesRead).toBe(3);
    expect(compiled.summary.recordsRead).toBe(3);
    expect(compiled.summary.validRequests).toBe(3);
    expect(compiled.summary.validItems).toBe(4);
    expect(compiled.summary.invalidLines).toBe(0);
    expect(compiled.summary.byAdapter).toEqual({ cli: 2, "slack-import": 1 });
    expect(compiled.summary.carries).toEqual({
      title: 3,
      note: 2,
      tags: 2,
      intents: 1,
      discoveredVia: 2,
      suppliedText: 0,
    });

    // Exact parity with `@warmhub/streams-kit` importCaptureId
    expect(importCaptureId("cli", "capture-smoke-rfc9110", "2026-12-07T00:00:00Z")).toBe(
      "f913c771-eddd-50cf-9962-79c56551fc6f",
    );

    const serialized = JSON.stringify(compiled.summary);
    expect(serialized).not.toContain("rfc-editor.org");
    expect(serialized).not.toContain("Reference HTTP semantics");
  });

  it("rejects invalid lines and URLs without leaking input text", () => {
    const tooMany = Array.from({ length: 21 }, (_, idx) => ({
      url: `https://example.com/${idx}`,
    }));
    const raw = [
      "{bad json}",
      JSON.stringify({ url: "file:///etc/passwd", savedAt: "2026-12-07T00:00:00Z" }),
      JSON.stringify({
        url: "https://example.com/bad-adapter",
        savedAt: "2026-12-07T00:00:00Z",
        adapter: "unknown",
      }),
      JSON.stringify({
        url: "https://example.com/ambiguous",
        items: [{ url: "https://example.com/a" }],
        savedAt: "2026-12-07T00:00:00Z",
      }),
      JSON.stringify({
        externalRecordId: "x".repeat(257),
        savedAt: "2026-12-07T00:00:00Z",
        items: [{ url: "https://example.com/a" }],
      }),
      JSON.stringify({
        externalRecordId: "too-many",
        savedAt: "2026-12-07T00:00:00Z",
        items: tooMany,
      }),
      JSON.stringify({ url: `https://example.com/${"a".repeat(280)}`, savedAt: "2026-12-07T00:00:00Z" }),
    ].join("\n");

    const compiled = compileCaptureBatch(raw, "acme/streams-examples-import");
    expect(compiled.summary.validRequests).toBe(1);
    expect(compiled.summary.invalidLines).toBe(6);
    expect(compiled.requests[0].items[0].externalRecordId.length).toBeLessThanOrEqual(256);
    expect(JSON.stringify(compiled.summary.invalidReasons)).not.toContain("/etc/passwd");
  });

  it("enforces personal single-graph PAT scope and rejects service accounts", async () => {
    expect(
      isServiceAccountIdentity({
        authenticated: true,
        identityWref: "wh:acme/service-accounts/streams-agent-bot",
      }),
    ).toBe(true);
    expect(
      isServiceAccountIdentity({
        authenticated: true,
        tokenName: "streams-agent-codex",
      }),
    ).toBe(true);

    expect(
      matchesCaptureScope(
        {
          authenticated: true,
          authMethod: "pat",
          scopes: [{ resource: "acme/g1", permissions: ["repo:read", "repo:write"] }],
        },
        "acme/g1",
      ),
    ).toBe(true);
    expect(
      matchesCaptureScope(
        {
          authenticated: true,
          authMethod: "pat",
          scopes: [{ resource: "acme/other", permissions: ["repo:read", "repo:write"] }],
        },
        "acme/g1",
      ),
    ).toBe(false);

    const active = await verifyCaptureDestination("acme/g1", "tok", "https://api.warmhub.ai", {
      auth: {
        whoami: async () => ({
          authenticated: true,
          authMethod: "pat",
          identityWref: "wh:users/alice",
          tokenName: "import-tmp",
          scopes: [{ resource: "acme/g1", permissions: ["repo:read", "repo:write"] }],
        }),
      },
      graph: {
        get: async () => ({ orgName: "acme", name: "g1" }),
      },
    });
    expect(active.ok).toBe(true);
  });

  it("delivers idempotently with receipt lookup, reconcile, --limit, 401 stop, and 502 retry", async () => {
    const compiled = compileCaptureBatch(
      [
        JSON.stringify({
          externalRecordId: "new-item",
          savedAt: "2026-12-07T00:00:00Z",
          url: "https://example.com/1",
        }),
        JSON.stringify({
          externalRecordId: "already-saved",
          savedAt: "2026-12-07T00:00:00Z",
          url: "https://example.com/2",
        }),
        JSON.stringify({
          externalRecordId: "pending-reconcile",
          savedAt: "2026-12-07T00:00:00Z",
          url: "https://example.com/3",
        }),
      ].join("\n"),
      "acme/g1",
    );

    const [rNew, rSaved, rPending] = compiled.requests;
    const state = new Map([
      [rNew.client.captureId, "missing"],
      [rSaved.client.captureId, "saved"],
      [rPending.client.captureId, "accepted"],
    ]);

    const fetchMock = vi.fn(async (url, init) => {
      const method = (init?.method ?? "GET").toUpperCase();
      if (method === "GET") {
        const id = decodeURIComponent(url.split("/v1/captures/")[1].replace(/\/receipt$/, ""));
        const cur = state.get(id);
        if (cur === "missing") {
          return new Response(JSON.stringify({ error: "CAPTURE_NOT_FOUND" }), { status: 404 });
        }
        return new Response(JSON.stringify(makeReceipt("acme/g1", id, cur)), { status: 200 });
      }
      if (method === "POST" && url.endsWith("/reconcile")) {
        const id = decodeURIComponent(url.split("/v1/captures/")[1].replace(/\/reconcile$/, ""));
        state.set(id, "saved");
        return new Response(JSON.stringify(makeReceipt("acme/g1", id, "saved")), { status: 200 });
      }
      if (method === "POST") {
        const body = JSON.parse(String(init.body));
        state.set(body.client.captureId, "saved");
        return new Response(JSON.stringify(makeReceipt("acme/g1", body.client.captureId, "saved")), {
          status: 202,
        });
      }
      return new Response("err", { status: 500 });
    });

    const res = await sendCaptureBatch(
      compiled.requests,
      { graph: "acme/g1", token: "t" },
      {},
      {
        fetch: fetchMock,
        sleep: async () => {},
        verifyDestination: async () => ({ ok: true, graph: "acme/g1" }),
      },
    );
    expect(res.exitCode).toBe(0);
    expect(res.report.saved).toBe(2);
    expect(res.report.alreadySaved).toBe(1);
    expect(res.report.failed).toBe(0);

    // --limit, 409 conflict continues, 502 retries with sleep
    const sleep = vi.fn(async () => {});
    let firstAttempts = 0;
    const retryRes = await sendCaptureBatch(
      compiled.requests,
      { graph: "acme/g1", token: "t", limit: 2 },
      {},
      {
        sleep,
        verifyDestination: async () => ({ ok: true, graph: "acme/g1" }),
        fetch: async (url, init) => {
          if ((init?.method ?? "GET").toUpperCase() === "GET") {
            return new Response(JSON.stringify({ error: "CAPTURE_NOT_FOUND" }), { status: 404 });
          }
          const body = JSON.parse(String(init.body));
          if (body.client.captureId === rNew.client.captureId) {
            firstAttempts += 1;
            if (firstAttempts === 1) return new Response("bad gw", { status: 502 });
            return new Response(JSON.stringify(makeReceipt("acme/g1", body.client.captureId, "saved")), {
              status: 202,
            });
          }
          return new Response(JSON.stringify({ error: "conflict" }), { status: 409 });
        },
      },
    );
    expect(firstAttempts).toBe(2);
    expect(sleep).toHaveBeenCalled();
    expect(retryRes.report.attempted).toBe(2);
    expect(retryRes.report.saved).toBe(1);
    expect(retryRes.report.refused).toBe(1);
    expect(retryRes.exitCode).toBe(1);

    // 401 stops immediately
    const unauth = await sendCaptureBatch(
      compiled.requests,
      { graph: "acme/g1", token: "t" },
      {},
      {
        fetch: async () => new Response("nope", { status: 401 }),
        sleep: async () => {},
        verifyDestination: async () => ({ ok: true, graph: "acme/g1" }),
      },
    );
    expect(unauth.exitCode).toBe(1);
    expect(unauth.report.attempted).toBe(1);
    expect(unauth.report.stoppedReason).toBe("401-unauthorized");
  });

  it("enforces dry-run, https URLs, and 0600 --token-file in CLI", async () => {
    const helpExit = await runCaptureCli(["--help"], { stdout: () => {} });
    expect(helpExit).toBe(0);

    const badService = await runCaptureCli(["--service", "http://evil.example.com"], {
      stdinText: "{}",
      stdout: () => {},
      stderr: () => {},
    });
    expect(badService).toBe(2);

    const badPerm = await runCaptureCli(
      ["--file", "a.jsonl", "--send", "--graph", "acme/g1", "--token-file", "/tmp/tok"],
      {
        readFile: async () =>
          JSON.stringify({ url: "https://example.com/1", savedAt: "2026-12-07T00:00:00Z" }),
        statMode: async () => 0o100644,
        stdout: () => {},
        stderr: () => {},
      },
    );
    expect(badPerm).toBe(2);
  });
});
