/**
 * Boundary credential loading, `GET /2/tweets/{id}` client with `minimal`
 * fallback, and pure response extraction/classification.
 */
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { parseEnvFile, readCapped } from "@warmhub/streams-kit";
import { measureText, scoreText } from "./score.js";
import {
  type ArticleTextSource,
  type FieldSetName,
  type LookupTarget,
  type NumericId,
  type ObservedFields,
  type ProbeOutcome,
  type ProbeRow,
  type XArticleFixture,
  type XCredential,
  type XTokenKind,
  isRecord
} from "./types.js";

const REQUEST_TIMEOUT_MS = 15_000;
const MAX_RESPONSE_BYTES = 4 * 1024 * 1024;
const VALID_TOKEN = /^[^\s\u0000-\u001f\u007f]+$/;

const ENV_KEYS: Readonly<Record<XTokenKind, ReadonlyArray<string>>> = {
  "app-bearer": ["X_BEARER_TOKEN"],
  "oauth2-user": ["X_USER_TOKEN"]
};

const FILE_KEYS: Readonly<Record<XTokenKind, ReadonlyArray<string>>> = {
  "app-bearer": ["X_BEARER_TOKEN", "BEARER_TOKEN"],
  "oauth2-user": ["X_USER_TOKEN", "USER_TOKEN"]
};

const DEFAULT_ENV_FILE = join(homedir(), ".config", "streams-enrichment", "x-api.env");

/**
 * Parses X credentials from key-value pairs.
 * Short names (`BEARER_TOKEN`, `USER_TOKEN`) are accepted from a dedicated file only,
 * never from process environment, so unrelated shell tokens are never sent to `api.x.com`.
 */
export const credentialsFrom = (
  values: Readonly<Record<string, string | undefined>>,
  from: "environment" | "file"
): ReadonlyArray<XCredential> => {
  const keyMap = from === "environment" ? ENV_KEYS : FILE_KEYS;
  const result: Array<XCredential> = [];
  for (const kind of ["app-bearer", "oauth2-user"] as const) {
    const raw = keyMap[kind].map((key) => values[key]).find((value) => value !== undefined && value !== "");
    if (raw === undefined) continue;
    if (!VALID_TOKEN.test(raw)) {
      throw new Error(`Invalid ${kind} token from ${from}: contains whitespace or control characters`);
    }
    result.push({ kind, source: from, token: raw });
  }
  return result;
};

export interface LoadCredentialsOptions {
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly envFilePath?: string;
}

export const loadXCredentials = async (options: LoadCredentialsOptions = {}): Promise<ReadonlyArray<XCredential>> => {
  const env = options.env ?? process.env;
  const envPath = options.envFilePath ?? (env.X_API_ENV !== undefined && env.X_API_ENV.trim() !== "" ? resolve(env.X_API_ENV) : DEFAULT_ENV_FILE);

  const byKind = new Map<XTokenKind, XCredential>();
  try {
    const rawFile = await readFile(envPath, "utf8");
    for (const cred of credentialsFrom(parseEnvFile(rawFile), "file")) {
      byKind.set(cred.kind, cred);
    }
  } catch (err) {
    const code = (err as { readonly code?: unknown } | null)?.code;
    if (code !== "ENOENT") throw err;
  }

  for (const cred of credentialsFrom(env, "environment")) {
    byKind.set(cred.kind, cred);
  }

  return (["app-bearer", "oauth2-user"] as const).flatMap((kind) => {
    const cred = byKind.get(kind);
    return cred !== undefined ? [cred] : [];
  });
};

export const buildTweetLookupUrl = (id: NumericId, fieldSet: FieldSetName): string => {
  const query =
    fieldSet === "full"
      ? "tweet.fields=article,article_title,note_tweet,entities,author_id,created_at,text&expansions=author_id&user.fields=name,username"
      : "tweet.fields=article,note_tweet,author_id,created_at,text";
  return `https://api.x.com/2/tweets/${id}?${query}`;
};

const emptyObservedFields = (): ObservedFields => ({
  topLevelKeys: [],
  articleKeys: [],
  articleTitleKeys: [],
  hasNoteTweet: false,
  hasAuthorExpansion: false
});

const nonEmptyString = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() !== "" ? value : undefined;

const contentStateText = (value: unknown): string | undefined => {
  if (!isRecord(value) || !Array.isArray(value.blocks)) return undefined;
  const lines = value.blocks
    .filter(isRecord)
    .map((block) => (typeof block.text === "string" ? block.text : ""))
    .filter((line) => line.trim() !== "");
  return lines.length > 0 ? lines.join("\n\n") : undefined;
};

const sanitizeCodeText = (raw: unknown): string =>
  String(raw ?? "")
    .replace(/[^A-Za-z0-9._:/ -]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);

export interface TweetObservation {
  readonly hasData: boolean;
  readonly fields: ObservedFields;
  readonly errors: ReadonlyArray<{ readonly type: string; readonly title: string }>;
  readonly textSource: ArticleTextSource;
  readonly bodyText: string;
  readonly combinedText: string;
}

export const extractTweetObservation = (body: unknown): TweetObservation => {
  const root = isRecord(body) ? body : {};
  const data = isRecord(root.data) ? root.data : undefined;
  const rawErrors = Array.isArray(root.errors) ? root.errors.filter(isRecord) : [];
  const errors = rawErrors.map((entry) => ({
    type: sanitizeCodeText(entry.type ?? "unknown"),
    title: sanitizeCodeText(entry.title ?? entry.message ?? "error")
  }));

  const includesUsers =
    isRecord(root.includes) && Array.isArray(root.includes.users) ? root.includes.users.filter(isRecord) : [];

  if (data === undefined) {
    return {
      hasData: false,
      fields: {
        ...emptyObservedFields(),
        hasAuthorExpansion: includesUsers.length > 0
      },
      errors,
      textSource: "none",
      bodyText: "",
      combinedText: ""
    };
  }

  const articleObj = isRecord(data.article) ? data.article : undefined;
  const articleKeys = articleObj !== undefined ? Object.keys(articleObj).sort() : [];
  const articleTitleObj = isRecord(data.article_title) ? data.article_title : undefined;
  const articleTitleKeys = articleTitleObj !== undefined ? Object.keys(articleTitleObj).sort() : [];
  const noteTweetObj = isRecord(data.note_tweet)
    ? data.note_tweet
    : isRecord(data.note_post)
      ? data.note_post
      : undefined;

  const fields: ObservedFields = {
    topLevelKeys: Object.keys(data).sort(),
    articleKeys,
    articleTitleKeys,
    hasNoteTweet: noteTweetObj !== undefined,
    hasAuthorExpansion: includesUsers.length > 0
  };

  let textSource: ArticleTextSource = "none";
  let bodyText = "";

  const plainText = nonEmptyString(articleObj?.plain_text);
  const blockText = contentStateText(articleObj?.content_state);
  const articleText = nonEmptyString(articleObj?.text) ?? nonEmptyString(articleObj?.body);
  const previewText = nonEmptyString(articleObj?.preview_text);
  const noteText = nonEmptyString(noteTweetObj?.text);
  const postText = articleKeys.length === 0 ? nonEmptyString(data.text) : undefined;

  if (plainText !== undefined) {
    textSource = "article.plain_text";
    bodyText = plainText;
  } else if (blockText !== undefined) {
    textSource = "article.content_state";
    bodyText = blockText;
  } else if (articleText !== undefined) {
    textSource = "article.text";
    bodyText = articleText;
  } else if (previewText !== undefined) {
    textSource = "article.preview_text";
    bodyText = previewText;
  } else if (noteText !== undefined) {
    textSource = "note_tweet";
    bodyText = noteText;
  } else if (postText !== undefined) {
    textSource = "post.text";
    bodyText = postText;
  }

  const title = nonEmptyString(articleObj?.title) ?? nonEmptyString(articleTitleObj?.title) ?? "";
  const dataAuthorId = nonEmptyString(data.author_id);
  const matchedUsers =
    dataAuthorId !== undefined ? includesUsers.filter((u) => u.id === dataAuthorId) : includesUsers;
  const authorUsers = matchedUsers.length > 0 ? matchedUsers : includesUsers;
  const authorText = authorUsers
    .flatMap((u) => [nonEmptyString(u.name), nonEmptyString(u.username)])
    .filter((s): s is string => s !== undefined)
    .join(" ");

  const combinedText = [title, authorText, bodyText].filter((s) => s !== "").join("\n");

  return {
    hasData: true,
    fields,
    errors,
    textSource,
    bodyText,
    combinedText
  };
};

const problemReasonFromBody = (body: unknown, status: number): string => {
  if (isRecord(body)) {
    const direct = sanitizeCodeText(body.title ?? body.detail ?? "");
    if (direct !== "") return `answered-${status}:${direct}`;
    if (Array.isArray(body.errors) && isRecord(body.errors[0])) {
      const first = sanitizeCodeText(body.errors[0].title ?? body.errors[0].message ?? "");
      if (first !== "") return `answered-${status}:${first}`;
    }
  }
  return `answered-${status}`;
};

export const classifyTweetResponse = (
  fixture: XArticleFixture,
  status: number,
  body: unknown
): { readonly fields: ObservedFields; readonly outcome: ProbeOutcome } => {
  const obs = extractTweetObservation(body);

  if (status < 200 || status >= 300) {
    return {
      fields: obs.fields,
      outcome: { kind: "http-error", status, reason: problemReasonFromBody(body, status) }
    };
  }

  if (!obs.hasData && obs.errors.length > 0) {
    return {
      fields: obs.fields,
      outcome: {
        kind: "api-error",
        errorTypes: obs.errors.map((e) => e.type),
        errorTitles: obs.errors.map((e) => e.title)
      }
    };
  }

  if (!obs.hasData) {
    return {
      fields: obs.fields,
      outcome: { kind: "http-error", status, reason: "invalid-body" }
    };
  }

  if ((obs.textSource === "post.text" || obs.textSource === "none") && obs.fields.articleKeys.length === 0) {
    const measured = measureText(obs.bodyText);
    return {
      fields: obs.fields,
      outcome: {
        kind: "post-only",
        bytes: measured.bytes,
        chars: measured.chars,
        outputSha256: measured.sha256
      }
    };
  }

  const measured = measureText(obs.bodyText);
  const scores = scoreText(
    obs.bodyText,
    { title: fixture.title, author: fixture.author, passage: fixture.passage },
    obs.combinedText
  );

  if (obs.textSource === "article.preview_text") {
    if (fixture.passage !== null && scores.passage === true) {
      return {
        fields: obs.fields,
        outcome: {
          kind: "whole",
          textSource: obs.textSource,
          bytes: measured.bytes,
          chars: measured.chars,
          outputSha256: measured.sha256,
          passageIntact: true,
          titleRight: scores.title,
          authorRight: scores.author
        }
      };
    }
    return {
      fields: obs.fields,
      outcome: {
        kind: "preview",
        textSource: obs.textSource,
        bytes: measured.bytes,
        chars: measured.chars,
        outputSha256: measured.sha256,
        passageIntact: false,
        titleRight: scores.title,
        authorRight: scores.author
      }
    };
  }

  if (
    obs.textSource === "article.plain_text" ||
    obs.textSource === "article.content_state" ||
    obs.textSource === "article.text" ||
    obs.textSource === "note_tweet"
  ) {
    if (fixture.passage === null) {
      return {
        fields: obs.fields,
        outcome: {
          kind: "unscored-body",
          textSource: obs.textSource,
          bytes: measured.bytes,
          chars: measured.chars,
          outputSha256: measured.sha256,
          titleRight: scores.title,
          authorRight: scores.author
        }
      };
    }
    if (scores.passage === true) {
      return {
        fields: obs.fields,
        outcome: {
          kind: "whole",
          textSource: obs.textSource,
          bytes: measured.bytes,
          chars: measured.chars,
          outputSha256: measured.sha256,
          passageIntact: true,
          titleRight: scores.title,
          authorRight: scores.author
        }
      };
    }
    return {
      fields: obs.fields,
      outcome: {
        kind: "preview",
        textSource: obs.textSource,
        bytes: measured.bytes,
        chars: measured.chars,
        outputSha256: measured.sha256,
        passageIntact: false,
        titleRight: scores.title,
        authorRight: scores.author
      }
    };
  }

  // `articleKeys.length > 0` without any recognized body/preview text field.
  return {
    fields: obs.fields,
    outcome: {
      kind: "preview",
      textSource: "none",
      bytes: 0,
      chars: 0,
      outputSha256: measureText("").sha256,
      passageIntact: false,
      titleRight: scores.title,
      authorRight: scores.author
    }
  };
};

export interface ProbeRequest {
  readonly fixture: XArticleFixture;
  readonly target: LookupTarget;
  readonly credential: XCredential;
  readonly runId: string;
  readonly now?: () => number;
  readonly fetch?: typeof globalThis.fetch;
}

const attemptLookup = async (
  fixture: XArticleFixture,
  requestedId: NumericId,
  credential: XCredential,
  fieldSet: FieldSetName,
  fetchFn: typeof globalThis.fetch
): Promise<{
  readonly fieldSet: FieldSetName;
  readonly httpStatus: number | null;
  readonly fields: ObservedFields;
  readonly outcome: ProbeOutcome;
}> => {
  const url = buildTweetLookupUrl(requestedId, fieldSet);
  let response: Response;
  try {
    response = await fetchFn(url, {
      method: "GET",
      headers: {
        authorization: `Bearer ${credential.token}`,
        accept: "application/json"
      },
      // Never forward an X credential across redirects.
      redirect: "manual",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });
  } catch (err) {
    const reason = err instanceof Error && err.name === "TimeoutError" ? "timed-out" : "network-error";
    return {
      fieldSet,
      httpStatus: null,
      fields: emptyObservedFields(),
      outcome: { kind: "unreachable", reason }
    };
  }

  if (response.status >= 300 && response.status < 400) {
    await response.body?.cancel().catch(() => undefined);
    return {
      fieldSet,
      httpStatus: response.status,
      fields: emptyObservedFields(),
      outcome: { kind: "http-error", status: response.status, reason: "redirect-refused" }
    };
  }

  let bodyBytes: { readonly bytes: Uint8Array; readonly cut: boolean };
  try {
    bodyBytes = await readCapped(response, MAX_RESPONSE_BYTES);
  } catch {
    return {
      fieldSet,
      httpStatus: response.status,
      fields: emptyObservedFields(),
      outcome: { kind: "unreachable", reason: "body-read-failed" }
    };
  }

  if (bodyBytes.cut) {
    return {
      fieldSet,
      httpStatus: response.status,
      fields: emptyObservedFields(),
      outcome: { kind: "http-error", status: response.status, reason: "response-too-large" }
    };
  }

  let parsed: unknown = undefined;
  try {
    parsed = JSON.parse(new TextDecoder().decode(bodyBytes.bytes)) as unknown;
  } catch {
    return {
      fieldSet,
      httpStatus: response.status,
      fields: emptyObservedFields(),
      outcome: {
        kind: "http-error",
        status: response.status,
        reason: response.ok ? "invalid-json" : `answered-${response.status}`
      }
    };
  }

  const classified = classifyTweetResponse(fixture, response.status, parsed);
  return {
    fieldSet,
    httpStatus: response.status,
    fields: classified.fields,
    outcome: classified.outcome
  };
};

export const probeTweetId = async (request: ProbeRequest): Promise<ProbeRow> => {
  const now = request.now ?? (() => Date.now());
  const fetchFn = request.fetch ?? ((input, init) => globalThis.fetch(input, init));
  const started = now();
  const requestedId = request.target === "wrapping-post" ? request.fixture.postId : request.fixture.articleId;

  let result = await attemptLookup(request.fixture, requestedId, request.credential, "full", fetchFn);
  let fallbackFromFull: string | undefined;

  if (result.outcome.kind === "http-error" && result.outcome.status === 400) {
    fallbackFromFull = result.outcome.reason;
    result = await attemptLookup(request.fixture, requestedId, request.credential, "minimal", fetchFn);
  }

  return {
    runId: request.runId,
    at: new Date(started).toISOString(),
    fixtureId: request.fixture.id,
    target: request.target,
    requestedId,
    tokenKind: request.credential.kind,
    fieldSet: result.fieldSet,
    ...(fallbackFromFull !== undefined ? { fallbackFromFull } : {}),
    httpStatus: result.httpStatus,
    fields: result.fields,
    outcome: result.outcome,
    ms: Math.max(0, now() - started)
  };
};
