/**
 * Formats recorded probe rows (`rows.jsonl`) into a Markdown report
 * keeping observed API results strictly separate from X API documentation.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseFixtureFile, type FixtureFile, type ProbeRow } from "./types.js";

const HERE = fileURLToPath(new URL("..", import.meta.url));

const formatBytes = (bytes: number): string =>
  bytes >= 1024 ? `${(bytes / 1024).toFixed(1)} KiB` : `${bytes} B`;

const outcomeSize = (row: ProbeRow): string => {
  const { outcome } = row;
  switch (outcome.kind) {
    case "whole":
    case "preview":
    case "unscored-body":
    case "post-only":
      return `${formatBytes(outcome.bytes)} (${outcome.chars} chars)`;
    case "api-error":
    case "http-error":
    case "unreachable":
      return "–";
  }
};

const outcomeSummary = (row: ProbeRow): string => {
  const { outcome } = row;
  switch (outcome.kind) {
    case "whole":
      return `**whole** (${outcome.textSource})`;
    case "preview":
      return `preview (${outcome.textSource})`;
    case "unscored-body":
      return `unscored-body (${outcome.textSource})`;
    case "post-only":
      return "post-only";
    case "api-error":
      return `api-error (${outcome.errorTitles.join(", ") || "error"})`;
    case "http-error":
      return `http-error (${outcome.reason})`;
    case "unreachable":
      return `unreachable (${outcome.reason})`;
  }
};

const passageCell = (row: ProbeRow): string => {
  const { outcome } = row;
  if (outcome.kind === "whole") return "intact";
  if (outcome.kind === "preview") return "absent";
  return "–";
};

const fieldSetCell = (row: ProbeRow): string =>
  row.fallbackFromFull !== undefined ? `${row.fieldSet} (fallback from full: ${row.fallbackFromFull})` : row.fieldSet;

export const formatResultsMarkdown = (rows: ReadonlyArray<ProbeRow>, fixtures: FixtureFile): string => {
  const out: Array<string> = [];
  out.push("# X Article official API spike results", "");
  out.push(
    `Generated from \`rows.jsonl\` (${rows.length} row${rows.length === 1 ? "" : "s"}; fixtures chosen ${fixtures.chosen}).`,
    ""
  );

  out.push("## Observed API results", "");
  if (rows.length === 0) {
    out.push("No live API calls have been run yet.", "");
  } else {
    out.push(
      "| Fixture | Target | Requested ID | Token | Field set | HTTP | Outcome | Article keys | Size | Passage |",
      "|---|---|---|---|---|---|---|---|---|---|"
    );
    for (const row of rows) {
      const keys = row.fields.articleKeys.length > 0 ? row.fields.articleKeys.join(", ") : "–";
      out.push(
        `| ${row.fixtureId} | ${row.target} | \`${row.requestedId}\` | ${row.tokenKind} | ${fieldSetCell(row)} | ${row.httpStatus ?? "–"} | ${outcomeSummary(row)} | ${keys} | ${outcomeSize(row)} | ${passageCell(row)} |`
      );
    }
    out.push("");

    const wrapping = rows.filter((row) => row.target === "wrapping-post");
    const standalone = rows.filter((row) => row.target === "standalone-article-id");
    const describeKinds = (group: ReadonlyArray<ProbeRow>): string => {
      if (group.length === 0) return "none run";
      const counts = new Map<string, number>();
      for (const row of group) counts.set(row.outcome.kind, (counts.get(row.outcome.kind) ?? 0) + 1);
      return [...counts.entries()].map(([k, v]) => `${k}×${v}`).join(", ");
    };
    out.push(
      `**Target comparison:** \`wrapping-post\` (${describeKinds(wrapping)}) vs \`standalone-article-id\` (${describeKinds(standalone)}).`,
      ""
    );
  }

  out.push("## Documented X API pricing and terms", "");
  out.push("*Read from `docs.x.com` on 2026-12-01, kept separate from observed API results:*", "");
  out.push(
    "- **Pricing (`https://docs.x.com/x-api/getting-started/pricing`):** Pay-per-usage credits with no monthly subscription (3M Post reads per monthly billing cycle before Enterprise). **Posts: Read = $0.005 per resource**; **User: Read = $0.010 per resource**, deduplicated within a 24-hour UTC window.",
    "- **Endpoints (`https://docs.x.com/x-api/posts/get-posts-by-id`, `https://docs.x.com/x-api/articles/introduction`):** `GET /2/tweets/{id}` lists both `BearerToken` and `OAuth2UserToken` in its security schemes. `Post.article` and `Post.article_title` list no sub-fields in the published OpenAPI schema. The documented Articles endpoints are write-only (`POST /2/articles/draft` and `POST /2/articles/{article_id}/publish`, which returns `post_id`).",
    "- **Developer Policy & Agreement (`https://docs.x.com/developer-terms/policy`, `https://docs.x.com/developer-terms/agreement`):** Offline X Content must remain synchronized with edits, deletions, and protected or withheld status (as soon as reasonably possible, or within 24 hours of request). Redistribution to third parties is restricted (suitable for a private graph only; never leak through a Stream). Developer Agreement §A(k) prohibits fine-tuning or training a foundation or frontier model on X Content, and §G requires keeping credentials private and owned by the caller.",
    ""
  );

  out.push("## Recommendation", "");
  if (rows.length === 0) {
    out.push("Pending live run with an X developer credential.", "");
  } else {
    const scoredWholeOnPost = rows.some(
      (row) => row.target === "wrapping-post" && row.outcome.kind === "whole"
    );
    const standaloneFailed = rows.some(
      (row) =>
        row.target === "standalone-article-id" &&
        (row.outcome.kind === "api-error" || row.outcome.kind === "http-error")
    );
    if (scoredWholeOnPost) {
      out.push(
        "The scored `wrapping-post` lookup returned `whole` article text. The result supports implementing X Article text acquisition in Streams Kit. [Published Streams Kit](https://www.npmjs.com/package/@warmhub/streams-kit)",
        ""
      );
      if (standaloneFailed) {
        out.push(
          "- Because `standalone-article-id` did not return the article directly, the kit implementation must resolve an X Article's wrapping post via `CaptureOccurrence.discoveredVia` when an article was saved from a referring post (and leave unlinked standalone `/i/article/{id}` items for signed-in browser full-depth fallback).",
          ""
        );
      }
      out.push(
        "- The capture worker used unauthenticated X oEmbed at the time of the trial. Adding a credential to that service would require a separate decision by the project owner.",
        ""
      );
    } else {
      out.push(
        "Recommend **recording the X API response as observed and falling back to a read by the person's own signed-in agent (\"full depth\")**: no scored `wrapping-post` lookup returned the intact article passage.",
        ""
      );
    }
  }

  return out.join("\n");
};

const readJsonLines = async (filePath: string): Promise<ReadonlyArray<ProbeRow>> => {
  try {
    const text = await readFile(filePath, "utf8");
    return text
      .split("\n")
      .filter((line) => line.trim() !== "")
      .map((line) => JSON.parse(line) as ProbeRow);
  } catch (err) {
    const code = (err as { readonly code?: unknown } | null)?.code;
    if (code === "ENOENT") return [];
    throw err;
  }
};

const main = async (): Promise<void> => {
  const fixturesRaw = JSON.parse(await readFile(join(HERE, "fixtures.json"), "utf8")) as unknown;
  const fixtures = parseFixtureFile(fixturesRaw);
  const resultsDir = join(HERE, "results");
  const rows = await readJsonLines(join(resultsDir, "rows.jsonl"));
  await mkdir(resultsDir, { recursive: true });
  await writeFile(join(resultsDir, "RESULTS.md"), formatResultsMarkdown(rows, fixtures), "utf8");
};

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
  });
}
