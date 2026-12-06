import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { formatResultsMarkdown } from "./report.js";
import {
  type FixtureFile,
  type ProbeRow,
  type XCredential,
  credentialSummary,
  parseFixtureFile,
  parseNumericId
} from "./types.js";
import { buildTweetLookupUrl, classifyTweetResponse, credentialsFrom, probeTweetId } from "./x-api.js";

const ROOT = resolve(import.meta.dirname, "..");
const FAKE_SECRET = "SECRET_TOKEN_MUST_NEVER_LEAK_12345";

const loadFixtures = (): FixtureFile =>
  parseFixtureFile(JSON.parse(readFileSync(join(ROOT, "fixtures.json"), "utf8")) as unknown);

const shumerFixture = () => {
  const fixture = loadFixtures().items.find((item) => item.id === "x-article-shumer");
  if (fixture === undefined) throw new Error("missing x-article-shumer fixture");
  return fixture;
};

const unscoredFixture = () => {
  const fixture = loadFixtures().items.find((item) => item.passage === null);
  if (fixture === undefined) throw new Error("missing unscored fixture");
  return fixture;
};

const testCredential: XCredential = {
  kind: "app-bearer",
  source: "environment",
  token: FAKE_SECRET
};

const jsonResponse = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" }
  });

describe("fixtures.json validation", () => {
  it("parses fixtures with distinct IDs, public X URLs, and a scored Shumer passage", () => {
    const fixtures = loadFixtures();
    expect(fixtures.items.length).toBeGreaterThanOrEqual(3);
    for (const item of fixtures.items) {
      expect(item.postId).not.toBe(item.articleId);
      expect(item.postLocator.startsWith("https://x.com/")).toBe(true);
      expect(item.articleLocator.startsWith("https://x.com/")).toBe(true);
    }
    const shumer = shumerFixture();
    expect(shumer.passage).toBeTruthy();
  });

  it("rejects duplicate ids, matching post/article ids, and invalid numeric ids", () => {
    const base = loadFixtures();
    const first = base.items[0]!;
    expect(() =>
      parseFixtureFile({
        ...base,
        items: [first, first]
      })
    ).toThrow(/duplicate fixture id/);

    expect(() =>
      parseFixtureFile({
        ...base,
        items: [{ ...first, articleId: first.postId }]
      })
    ).toThrow(/must be distinct/);

    expect(() => parseNumericId("not-digits", "postId")).toThrow(/numeric string/);
    expect(() => parseNumericId("12345678901234567890", "postId")).toThrow(/numeric string/);
  });
});

describe("credential loading boundaries", () => {
  it("accepts long names from environment and ignores short names there", () => {
    const creds = credentialsFrom(
      {
        BEARER_TOKEN: "should-be-ignored",
        USER_TOKEN: "should-be-ignored",
        X_BEARER_TOKEN: FAKE_SECRET
      },
      "environment"
    );
    expect(creds).toEqual([{ kind: "app-bearer", source: "environment", token: FAKE_SECRET }]);
    expect(credentialSummary(creds[0]!)).toEqual({ kind: "app-bearer", source: "environment" });
  });

  it("accepts both long and short names in dedicated env files", () => {
    const creds = credentialsFrom(
      {
        BEARER_TOKEN: "file-bearer",
        USER_TOKEN: "file-user"
      },
      "file"
    );
    expect(creds).toEqual([
      { kind: "app-bearer", source: "file", token: "file-bearer" },
      { kind: "oauth2-user", source: "file", token: "file-user" }
    ]);
  });

  it("rejects whitespace or control chars without leaking the secret value", () => {
    let caught: Error | undefined;
    try {
      credentialsFrom({ X_BEARER_TOKEN: "bad token with spaces" }, "environment");
    } catch (err) {
      caught = err as Error;
    }
    expect(caught).toBeInstanceOf(Error);
    expect(caught?.message).not.toContain("bad token with spaces");
  });
});

describe("URL builder", () => {
  it("builds full and minimal /2/tweets/{id} URLs", () => {
    const id = parseNumericId("2021256989876109403", "postId");
    const full = buildTweetLookupUrl(id, "full");
    const minimal = buildTweetLookupUrl(id, "minimal");
    expect(full).toBe(
      "https://api.x.com/2/tweets/2021256989876109403?tweet.fields=article,article_title,note_tweet,entities,author_id,created_at,text&expansions=author_id&user.fields=name,username"
    );
    expect(minimal).toBe(
      "https://api.x.com/2/tweets/2021256989876109403?tweet.fields=article,note_tweet,author_id,created_at,text"
    );
  });
});

describe("response classification and probing", () => {
  it("classifies article.plain_text with intact passage as whole across formatting differences", () => {
    const shumer = shumerFixture();
    const res = classifyTweetResponse(shumer, 200, {
      data: {
        id: shumer.postId,
        author_id: "42",
        text: "https://t.co/ivXRKXJvQg",
        article: {
          title: "Something Big Is Happening",
          plain_text: "Opening paragraph.\n\nAI isn\u2019t replacing one specific skill.\nIt\u2019s a general substitute for cognitive work in 2026."
        }
      },
      includes: {
        users: [{ id: "42", name: "Matt Shumer", username: "mattshumer_" }]
      }
    });

    expect(res.fields.articleKeys).toEqual(["plain_text", "title"]);
    expect(res.fields.hasAuthorExpansion).toBe(true);
    expect(res.outcome.kind).toBe("whole");
    if (res.outcome.kind === "whole") {
      expect(res.outcome.textSource).toBe("article.plain_text");
      expect(res.outcome.passageIntact).toBe(true);
      expect(res.outcome.titleRight).toBe(true);
      expect(res.outcome.authorRight).toBe(true);
    }
  });

  it("classifies article.content_state.blocks with intact passage as whole", () => {
    const shumer = shumerFixture();
    const res = classifyTweetResponse(shumer, 200, {
      data: {
        id: shumer.postId,
        text: "https://t.co/ivXRKXJvQg",
        article: {
          title: "Something Big Is Happening",
          content_state: {
            blocks: [
              { text: "Intro section." },
              { text: "AI isn't replacing one specific skill. It's a general substitute for cognitive work." }
            ]
          }
        }
      }
    });

    expect(res.outcome.kind).toBe("whole");
    if (res.outcome.kind === "whole") {
      expect(res.outcome.textSource).toBe("article.content_state");
    }
  });

  it("classifies article.preview_text without passage as preview even when title and author match", () => {
    const shumer = shumerFixture();
    const res = classifyTweetResponse(shumer, 200, {
      data: {
        id: shumer.postId,
        author_id: "42",
        text: "https://t.co/ivXRKXJvQg",
        article: {
          title: "Something Big Is Happening",
          preview_text: "I spent six years building AI companies and this week changed everything."
        }
      },
      includes: {
        users: [{ id: "42", name: "Matt Shumer", username: "mattshumer_" }]
      }
    });

    expect(res.outcome.kind).toBe("preview");
    if (res.outcome.kind === "preview") {
      expect(res.outcome.textSource).toBe("article.preview_text");
      expect(res.outcome.passageIntact).toBe(false);
      expect(res.outcome.titleRight).toBe(true);
      expect(res.outcome.authorRight).toBe(true);
    }
  });

  it("never claims whole when fixture.passage is null (classifies as unscored-body)", () => {
    const fixture = unscoredFixture();
    const res = classifyTweetResponse(fixture, 200, {
      data: {
        id: fixture.postId,
        text: "https://t.co/example",
        article: {
          title: "Unscored Probe Article",
          plain_text: "A long body that cannot be verified without an independent passage."
        }
      }
    });

    expect(res.outcome.kind).toBe("unscored-body");
    if (res.outcome.kind === "unscored-body") {
      expect(res.outcome.textSource).toBe("article.plain_text");
      expect(res.outcome.bytes).toBeGreaterThan(0);
    }
  });

  it("classifies wrapper-only tweets as post-only", () => {
    const shumer = shumerFixture();
    const res = classifyTweetResponse(shumer, 200, {
      data: {
        id: shumer.postId,
        text: "https://t.co/ivXRKXJvQg"
      }
    });

    expect(res.fields.articleKeys).toEqual([]);
    expect(res.outcome.kind).toBe("post-only");
  });

  it("classifies HTTP 200 errors[] without data as api-error", () => {
    const shumer = shumerFixture();
    const res = classifyTweetResponse(shumer, 200, {
      errors: [
        {
          resource_id: shumer.articleId,
          type: "https://api.twitter.com/2/problems/resource-not-found",
          title: "Not Found Error"
        }
      ]
    });

    expect(res.outcome).toEqual({
      kind: "api-error",
      errorTypes: ["https://api.twitter.com/2/problems/resource-not-found"],
      errorTitles: ["Not Found Error"]
    });
  });

  it("retries once with minimal on HTTP 400 and never leaks the credential", async () => {
    const shumer = shumerFixture();
    const calls: Array<string> = [];
    const fakeFetch: typeof fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      calls.push(url);
      expect(init?.redirect).toBe("manual");
      if (calls.length === 1) {
        return jsonResponse({ title: "Invalid Request", detail: "unknown field article_title" }, 400);
      }
      return jsonResponse({
        data: {
          id: shumer.postId,
          text: "https://t.co/ivXRKXJvQg",
          article: {
            plain_text: "AI isn't replacing one specific skill. It's a general substitute for cognitive work."
          }
        }
      });
    };

    const row = await probeTweetId({
      fixture: shumer,
      target: "wrapping-post",
      credential: testCredential,
      runId: "run-1",
      now: () => 1_700_000_000_000,
      fetch: fakeFetch
    });

    expect(calls).toHaveLength(2);
    expect(calls[0]).toContain("article_title");
    expect(calls[1]).not.toContain("article_title");
    expect(row.fieldSet).toBe("minimal");
    expect(row.fallbackFromFull).toBe("answered-400:Invalid Request");
    expect(row.outcome.kind).toBe("whole");
    expect(JSON.stringify(row)).not.toContain(FAKE_SECRET);
  });

  it("handles 401/403/429, 302 redirects, and network rejections cleanly", async () => {
    const shumer = shumerFixture();

    for (const status of [401, 403, 429] as const) {
      const row = await probeTweetId({
        fixture: shumer,
        target: "wrapping-post",
        credential: testCredential,
        runId: "run-err",
        fetch: async () => jsonResponse({ title: "Denied" }, status)
      });
      expect(row.outcome).toEqual({
        kind: "http-error",
        status,
        reason: `answered-${status}:Denied`
      });
      expect(JSON.stringify(row)).not.toContain(FAKE_SECRET);
    }

    const redirectRow = await probeTweetId({
      fixture: shumer,
      target: "wrapping-post",
      credential: testCredential,
      runId: "run-redir",
      fetch: async () => new Response(null, { status: 302, headers: { location: "https://evil.example/" } })
    });
    expect(redirectRow.outcome).toEqual({
      kind: "http-error",
      status: 302,
      reason: "redirect-refused"
    });

    const netRow = await probeTweetId({
      fixture: shumer,
      target: "wrapping-post",
      credential: testCredential,
      runId: "run-net",
      fetch: async () => {
        throw new Error("socket hang up");
      }
    });
    expect(netRow.outcome).toEqual({
      kind: "unreachable",
      reason: "network-error"
    });
  });
});

describe("Markdown report formatting", () => {
  it("keeps empty reports honest as pending", () => {
    const md = formatResultsMarkdown([], loadFixtures());
    expect(md).toContain("No live API calls have been run yet.");
    expect(md).toContain("Pending live run with an X developer credential.");
  });

  it("points readers to the published Streams Kit on a scored whole hit without leaking prose or tokens", () => {
    const fixtures = loadFixtures();
    const shumer = shumerFixture();
    const secretProse = "UNIQUE_PRIVATE_PROSE_MUST_NOT_APPEAR";

    const rows: ReadonlyArray<ProbeRow> = [
      {
        runId: "r1",
        at: "2026-12-01T21:00:00.000Z",
        fixtureId: shumer.id,
        target: "wrapping-post",
        requestedId: shumer.postId,
        tokenKind: "app-bearer",
        fieldSet: "full",
        httpStatus: 200,
        fields: {
          topLevelKeys: ["article", "author_id", "id", "text"],
          articleKeys: ["plain_text", "title"],
          articleTitleKeys: [],
          hasNoteTweet: false,
          hasAuthorExpansion: true
        },
        outcome: {
          kind: "whole",
          textSource: "article.plain_text",
          bytes: 12000,
          chars: 11800,
          outputSha256: "abc123",
          passageIntact: true,
          titleRight: true,
          authorRight: true
        },
        ms: 210
      },
      {
        runId: "r1",
        at: "2026-12-01T21:00:01.000Z",
        fixtureId: shumer.id,
        target: "standalone-article-id",
        requestedId: shumer.articleId,
        tokenKind: "app-bearer",
        fieldSet: "full",
        httpStatus: 200,
        fields: {
          topLevelKeys: [],
          articleKeys: [],
          articleTitleKeys: [],
          hasNoteTweet: false,
          hasAuthorExpansion: false
        },
        outcome: {
          kind: "api-error",
          errorTypes: ["https://api.twitter.com/2/problems/resource-not-found"],
          errorTitles: ["Not Found Error"]
        },
        ms: 190
      }
    ];

    const md = formatResultsMarkdown(rows, fixtures);
    expect(md).toContain("implementing X Article text acquisition in Streams Kit");
    expect(md).toContain("https://www.npmjs.com/package/@warmhub/streams-kit");
    expect(md).toContain("CaptureOccurrence.discoveredVia");
    expect(md).not.toContain(FAKE_SECRET);
    expect(md).not.toContain(secretProse);
  });

  it("recommends signed-in browser fallback when API only yields preview", () => {
    const fixtures = loadFixtures();
    const shumer = shumerFixture();
    const rows: ReadonlyArray<ProbeRow> = [
      {
        runId: "r2",
        at: "2026-12-01T21:00:00.000Z",
        fixtureId: shumer.id,
        target: "wrapping-post",
        requestedId: shumer.postId,
        tokenKind: "app-bearer",
        fieldSet: "full",
        httpStatus: 200,
        fields: {
          topLevelKeys: ["article", "id", "text"],
          articleKeys: ["preview_text", "title"],
          articleTitleKeys: [],
          hasNoteTweet: false,
          hasAuthorExpansion: false
        },
        outcome: {
          kind: "preview",
          textSource: "article.preview_text",
          bytes: 280,
          chars: 280,
          outputSha256: "def456",
          passageIntact: false,
          titleRight: true,
          authorRight: null
        },
        ms: 150
      }
    ];

    const md = formatResultsMarkdown(rows, fixtures);
    expect(md).toContain("falling back to a read by the person's own signed-in agent (\"full depth\")");
  });
});
