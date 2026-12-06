/**
 * Core domain types, branded primitives, and boundary parsers for the X Article
 * official API spike.
 */

export type NumericId = string & { readonly __brand: "NumericId" };

const NUMERIC_ID = /^\d{1,19}$/;

export const parseNumericId = (raw: unknown, label: string): NumericId => {
  if (typeof raw !== "string" || !NUMERIC_ID.test(raw)) {
    throw new Error(`${label} must be a 1-to-19 digit numeric string`);
  }
  return raw as NumericId;
};

export type XTokenKind = "app-bearer" | "oauth2-user";

export interface XCredential {
  readonly kind: XTokenKind;
  readonly source: "environment" | "file";
  readonly token: string;
}

/** Safe summary of a loaded credential without the secret value. */
export const credentialSummary = (
  cred: XCredential
): { readonly kind: XTokenKind; readonly source: "environment" | "file" } => ({
  kind: cred.kind,
  source: cred.source
});

export type LookupTarget = "wrapping-post" | "standalone-article-id";

export type FieldSetName = "full" | "minimal";

export type ArticleTextSource =
  | "article.plain_text"
  | "article.content_state"
  | "article.text"
  | "article.preview_text"
  | "note_tweet"
  | "post.text"
  | "none";

export interface XArticleFixture {
  readonly id: string;
  readonly postId: NumericId;
  readonly articleId: NumericId;
  readonly postLocator: string;
  readonly articleLocator: string;
  readonly title: string | null;
  readonly author: string | null;
  readonly handle: string | null;
  readonly passage: string | null;
  readonly passageSource: string | null;
  readonly why: string;
}

export interface FixtureFile {
  readonly chosen: string;
  readonly howChosen: string;
  readonly items: ReadonlyArray<XArticleFixture>;
}

export interface ObservedFields {
  readonly topLevelKeys: ReadonlyArray<string>;
  readonly articleKeys: ReadonlyArray<string>;
  readonly articleTitleKeys: ReadonlyArray<string>;
  readonly hasNoteTweet: boolean;
  readonly hasAuthorExpansion: boolean;
}

export type ProbeOutcome =
  | {
      readonly kind: "whole";
      readonly textSource: ArticleTextSource;
      readonly bytes: number;
      readonly chars: number;
      readonly outputSha256: string;
      readonly passageIntact: true;
      readonly titleRight: boolean | null;
      readonly authorRight: boolean | null;
    }
  | {
      readonly kind: "preview";
      readonly textSource: ArticleTextSource;
      readonly bytes: number;
      readonly chars: number;
      readonly outputSha256: string;
      readonly passageIntact: false;
      readonly titleRight: boolean | null;
      readonly authorRight: boolean | null;
    }
  | {
      readonly kind: "unscored-body";
      readonly textSource: ArticleTextSource;
      readonly bytes: number;
      readonly chars: number;
      readonly outputSha256: string;
      readonly titleRight: boolean | null;
      readonly authorRight: boolean | null;
    }
  | {
      readonly kind: "post-only";
      readonly bytes: number;
      readonly chars: number;
      readonly outputSha256: string;
    }
  | {
      readonly kind: "api-error";
      readonly errorTypes: ReadonlyArray<string>;
      readonly errorTitles: ReadonlyArray<string>;
    }
  | {
      readonly kind: "http-error";
      readonly status: number;
      readonly reason: string;
    }
  | {
      readonly kind: "unreachable";
      readonly reason: string;
    };

export interface ProbeRow {
  readonly runId: string;
  readonly at: string;
  readonly fixtureId: string;
  readonly target: LookupTarget;
  readonly requestedId: NumericId;
  readonly tokenKind: XTokenKind;
  readonly fieldSet: FieldSetName;
  readonly fallbackFromFull?: string;
  readonly httpStatus: number | null;
  readonly fields: ObservedFields;
  readonly outcome: ProbeOutcome;
  readonly ms: number;
}

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const requireNonEmptyString = (value: unknown, label: string): string => {
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`${label} must be a non-empty string`);
  }
  return value;
};

const parseNullableString = (value: unknown, label: string): string | null => {
  if (value === null) return null;
  if (typeof value === "string") return value;
  throw new Error(`${label} must be a string or null`);
};

/** Validates a fixture file at the boundary and enforces all item invariants. */
export const parseFixtureFile = (raw: unknown): FixtureFile => {
  if (!isRecord(raw)) throw new Error("fixtures file must be a JSON object");
  const chosen = requireNonEmptyString(raw.chosen, "fixtures.chosen");
  const howChosen = requireNonEmptyString(raw.howChosen, "fixtures.howChosen");
  if (!Array.isArray(raw.items) || raw.items.length === 0) {
    throw new Error("fixtures.items must be a non-empty array");
  }

  const seenIds = new Set<string>();
  const items: Array<XArticleFixture> = [];

  for (const [index, entry] of raw.items.entries()) {
    const label = `fixtures.items[${index}]`;
    if (!isRecord(entry)) throw new Error(`${label} must be an object`);
    const id = requireNonEmptyString(entry.id, `${label}.id`);
    if (seenIds.has(id)) throw new Error(`duplicate fixture id: ${id}`);
    seenIds.add(id);

    const postId = parseNumericId(entry.postId, `${label}.postId`);
    const articleId = parseNumericId(entry.articleId, `${label}.articleId`);
    if (postId === articleId) {
      throw new Error(`${label}: postId and articleId must be distinct`);
    }

    const postLocator = requireNonEmptyString(entry.postLocator, `${label}.postLocator`);
    if (!postLocator.startsWith("https://x.com/") || !postLocator.endsWith(`/${postId}`)) {
      throw new Error(`${label}.postLocator must start with https://x.com/ and end with /${postId}`);
    }

    const articleLocator = requireNonEmptyString(entry.articleLocator, `${label}.articleLocator`);
    if (!articleLocator.startsWith("https://x.com/") || !articleLocator.endsWith(`/${articleId}`)) {
      throw new Error(`${label}.articleLocator must start with https://x.com/ and end with /${articleId}`);
    }

    const title = parseNullableString(entry.title, `${label}.title`);
    const author = parseNullableString(entry.author, `${label}.author`);
    const handle = parseNullableString(entry.handle, `${label}.handle`);
    const passage = parseNullableString(entry.passage, `${label}.passage`);
    const passageSource = parseNullableString(entry.passageSource, `${label}.passageSource`);
    const why = typeof entry.why === "string" ? entry.why : "";

    items.push({
      id,
      postId,
      articleId,
      postLocator,
      articleLocator,
      title,
      author,
      handle,
      passage,
      passageSource,
      why
    });
  }

  return { chosen, howChosen, items };
};
