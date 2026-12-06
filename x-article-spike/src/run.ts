/**
 * CLI runner for the X Article official API spike.
 *
 *   pnpm exec tsx x-article-spike/src/run.ts --plan
 *   pnpm exec tsx x-article-spike/src/run.ts
 */
import { randomUUID } from "node:crypto";
import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { formatResultsMarkdown } from "./report.js";
import {
  type LookupTarget,
  type ProbeRow,
  type XTokenKind,
  credentialSummary,
  parseFixtureFile
} from "./types.js";
import { loadXCredentials, probeTweetId } from "./x-api.js";

const HERE = fileURLToPath(new URL("..", import.meta.url));
const REQUEST_PAUSE_MS = 1000;
// Documented unit costs on https://docs.x.com/x-api/getting-started/pricing (read 2026-12-01):
// Posts: Read ($0.005) + expanded User: Read ($0.010) = up to $0.015 per full lookup.
const MAX_USD_PER_FULL_LOOKUP = 0.015;

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

const parseTargetArg = (raw: string | undefined): ReadonlyArray<LookupTarget> => {
  if (raw === undefined || raw === "both") return ["wrapping-post", "standalone-article-id"];
  if (raw === "wrapping-post" || raw === "standalone-article-id") return [raw];
  throw new Error(`--target must be one of: both, wrapping-post, standalone-article-id (got ${raw})`);
};

const parseTokenArg = (raw: string | undefined): "all" | XTokenKind => {
  if (raw === undefined || raw === "all") return "all";
  if (raw === "app-bearer" || raw === "oauth2-user") return raw;
  throw new Error(`--token must be one of: all, app-bearer, oauth2-user (got ${raw})`);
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

const main = async (): Promise<number> => {
  const { values } = parseArgs({
    options: {
      plan: { type: "boolean", default: false },
      target: { type: "string" },
      token: { type: "string" },
      fixture: { type: "string" }
    }
  });

  const targets = parseTargetArg(values.target);
  const tokenFilter = parseTokenArg(values.token);

  const fixturesRaw = JSON.parse(await readFile(join(HERE, "fixtures.json"), "utf8")) as unknown;
  const fixtures = parseFixtureFile(fixturesRaw);
  const selectedFixtures =
    values.fixture !== undefined
      ? fixtures.items.filter((item) => item.id === values.fixture)
      : fixtures.items;

  if (values.fixture !== undefined && selectedFixtures.length === 0) {
    throw new Error(`unknown fixture id: ${values.fixture}`);
  }

  const allCredentials = await loadXCredentials();
  const credentials =
    tokenFilter === "all" ? allCredentials : allCredentials.filter((cred) => cred.kind === tokenFilter);

  if (values.plan) {
    const callsPerCredential = selectedFixtures.length * targets.length;
    const callsPlanned = callsPerCredential * credentials.length;
    console.log(
      JSON.stringify(
        {
          fixtures: selectedFixtures.map((item) => ({
            id: item.id,
            hasPassage: item.passage !== null,
            postId: item.postId,
            articleId: item.articleId
          })),
          targets,
          credentials: credentials.map(credentialSummary),
          callsPlanned,
          callsPerCredential,
          estimatedMaxUsdPerCredential: Number((callsPerCredential * MAX_USD_PER_FULL_LOOKUP).toFixed(3)),
          estimatedMaxUsd: Number((callsPlanned * MAX_USD_PER_FULL_LOOKUP).toFixed(3))
        },
        null,
        2
      )
    );
    return 0;
  }

  if (credentials.length === 0) {
    console.log(
      JSON.stringify(
        {
          notRun: "no-credential",
          how: "Place X_BEARER_TOKEN=... (and optionally X_USER_TOKEN=...) in ~/.config/streams-enrichment/x-api.env or set X_API_ENV / X_BEARER_TOKEN"
        },
        null,
        2
      )
    );
    return 2;
  }

  const runId = randomUUID();
  const resultsDir = join(HERE, "results");
  const rowsPath = join(resultsDir, "rows.jsonl");
  const reportPath = join(resultsDir, "RESULTS.md");
  await mkdir(resultsDir, { recursive: true });

  const plan: Array<{
    readonly fixture: (typeof selectedFixtures)[number];
    readonly target: LookupTarget;
    readonly credential: (typeof credentials)[number];
  }> = [];
  for (const fixture of selectedFixtures) {
    for (const target of targets) {
      for (const credential of credentials) {
        plan.push({ fixture, target, credential });
      }
    }
  }

  const newRows: Array<ProbeRow> = [];
  for (const [index, step] of plan.entries()) {
    const row = await probeTweetId({
      fixture: step.fixture,
      target: step.target,
      credential: step.credential,
      runId
    });
    newRows.push(row);
    await appendFile(rowsPath, `${JSON.stringify(row)}\n`, "utf8");
    if (index < plan.length - 1) {
      await sleep(REQUEST_PAUSE_MS);
    }
  }

  const allRows = await readJsonLines(rowsPath);
  await writeFile(reportPath, formatResultsMarkdown(allRows, fixtures), "utf8");

  const outcomesByKind: Record<string, number> = {};
  for (const row of newRows) {
    outcomesByKind[row.outcome.kind] = (outcomesByKind[row.outcome.kind] ?? 0) + 1;
  }

  console.log(
    JSON.stringify(
      {
        runId,
        requests: newRows.length,
        outcomesByKind,
        resultsFile: "results/rows.jsonl",
        reportFile: "results/RESULTS.md"
      },
      null,
      2
    )
  );
  return 0;
};

main().then(
  (code) => {
    process.exitCode = code;
  },
  (err: unknown) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
  }
);
