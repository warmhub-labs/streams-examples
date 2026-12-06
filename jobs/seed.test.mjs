import { expect, test, vi } from "vitest";
import fixture from "./fixtures.json" with { type: "json" };
import { matchesCaptureScope, seedExamples } from "./seed.mjs";

const graph = "example/streams-examples-try";
const auth = { authenticated: true, authMethod: "pat" };
const scope = { resource: graph, permissions: ["repo:read", "repo:write"] };
const receipt = (state) => ({
  schemaVersion: "capture.v1",
  issuer: "service",
  captureId: fixture.captureId,
  target: { connectionId: graph },
  items: fixture.items.map(({ itemId }) => ({ itemId, state })),
});

test("checks an exact capture scope before any request can reach Streams", async () => {
  expect(matchesCaptureScope({ ...auth, scopes: [scope] }, graph)).toBe(true);
  expect(matchesCaptureScope({ ...auth, scopes: [scope, { ...scope, resource: "elsewhere/graph" }] }, graph)).toBe(false);
  expect(matchesCaptureScope({ ...auth, scopes: [{ resource: graph, permissions: ["repo:read"] }] }, graph)).toBe(false);
  expect(matchesCaptureScope({ ...auth, authMethod: "oauth", scopes: [scope] }, graph)).toBe(false);

  const send = vi.fn();
  const destination = vi.fn(async () => false);
  await expect(seedExamples("example/streams.capture", "fixture", send, destination)).rejects.toThrow("throwaway");
  expect(destination).not.toHaveBeenCalled();
  await expect(seedExamples(graph, "fixture", send, destination)).rejects.toThrow("destination check");
  expect(send).not.toHaveBeenCalled();
});

test("uses the service's fixture receipt before sending or repeating a capture", async () => {
  const send = vi.fn()
    .mockResolvedValueOnce(Response.json({ error: "CAPTURE_NOT_FOUND" }, { status: 404 }))
    .mockResolvedValueOnce(Response.json(receipt("saved"), { status: 201 }))
    .mockResolvedValueOnce(Response.json(receipt("saved")));
  const destination = async () => true;
  const expected = { saved: 4, pending: 0, refused: 0 };

  await expect(seedExamples(graph, "fixture", send, destination)).resolves.toEqual(expected);
  expect(send.mock.calls[0][1].method).toBe("GET");
  expect(send.mock.calls[1][1].method).toBe("POST");
  expect(send.mock.calls[1][1].redirect).toBe("error");
  expect(JSON.parse(send.mock.calls[1][1].body)).toMatchObject({
    client: { captureId: fixture.captureId },
    target: { connectionId: graph },
    items: fixture.items,
  });
  await expect(seedExamples(graph, "fixture", send, destination)).resolves.toEqual(expected);
  expect(send).toHaveBeenCalledTimes(3);
});

test("reconciles accepted work and rejects a returned receipt for another graph", async () => {
  const differentTarget = { ...receipt("saved"), target: { connectionId: "elsewhere/graph" } };
  const send = vi.fn()
    .mockResolvedValueOnce(Response.json(receipt("accepted")))
    .mockResolvedValueOnce(Response.json(differentTarget));
  await expect(seedExamples(graph, "fixture", send, async () => true)).rejects.toThrow("unexpected fixture receipt");
  expect(send.mock.calls[1][0].pathname).toContain("/reconcile");
});

test("reconciles pending saves when other saves were refused", async () => {
  const previous = receipt("saved");
  previous.items[2].state = "accepted";
  previous.items[3].state = "rejected";
  const reconciled = receipt("saved");
  reconciled.items[3].state = "rejected";
  const send = vi.fn()
    .mockResolvedValueOnce(Response.json(previous))
    .mockResolvedValueOnce(Response.json(reconciled));
  await expect(seedExamples(graph, "fixture", send, async () => true))
    .resolves.toEqual({ saved: 3, pending: 0, refused: 1 });
  expect(send.mock.calls[1][0].pathname).toContain("/reconcile");
});
