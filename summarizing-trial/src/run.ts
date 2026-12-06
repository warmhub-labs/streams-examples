/**
 * Runs the summarizing trial, one step at a time. Each step can be run again: it does only what is not yet in the rows.
 *
 *   tsx summarizing-trial/src/run.ts plan --texts <dir>          no model call: checks the six texts
 *   tsx summarizing-trial/src/run.ts conclusions --texts <dir>   6 calls: each paper's conclusions, fixed before any arm runs
 *   tsx summarizing-trial/src/run.ts summarize --texts <dir>     90 calls: 6 papers, 5 arms, 3 repeats
 *   tsx summarizing-trial/src/run.ts summarize --texts <dir> --arms haiku-low-extract,haiku-low-extract-rules --scratch <dir>
 *                                                                         the extract-then-write run: 36 calls, those two arms only
 *   tsx summarizing-trial/src/run.ts grade --texts <dir>         one call a summary, and one for each of 6 controls
 *
 * `--texts` is the spike's kept work directory (`enrichment/.cache/r1/work`): `<id>/cloudflare/output.md` for
 * each paper. A text whose hash is not the one in `trial.ts` stops the run.
 *
 * The model key is read from the environment (`ANTHROPIC_API_KEY`) or from a file named by
 * `SUMMARIZING_TRIAL_ANTHROPIC_ENV` holding a line `ANTHROPIC_API_KEY=…`; with neither, the SDK uses the sign-in
 * `ant auth login` left. It is never printed and never written to a row. The API's address is fixed here, so a key
 * never goes to whatever `ANTHROPIC_BASE_URL` names.
 */
import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { randomUUID } from "node:crypto";
import Anthropic from "@anthropic-ai/sdk";
import {
  ALL_ARMS, ARMS, CONCLUSIONS_ASK, CONCLUSIONS_SCHEMA, CONTROLS, GRADER, GRADER_SYSTEM, GRADE_SCHEMA, MOST_TOKENS, PAPERS, REPEATS, SUMMARY_SYSTEM,
  askOf, gradeAsk, messageOf, priceOf, quoteOffset, sha256, summaryMessage, twoParts, wordsIn, type Arm, type Conclusion, type PaperId
} from "./trial.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const RESULTS = join(HERE, "..", "results");
const SUMMARIES = join(RESULTS, "summaries.jsonl");
const GRADES = join(RESULTS, "grades.jsonl");
const CONCLUSIONS = join(RESULTS, "conclusions.json");
const API = "https://api.anthropic.com";

export interface SummaryRow {
  runId: string; at: string; paper: string; arm: string; repeat: number; ok: boolean; reason: string | null;
  modelSent: string; modelReturned: string | null; thinkingSent: string | null; effortSent: string | null; stopReason: string | null;
  inputTokens: number; outputTokens: number; thinkingTokens: number | null; thinkingBlocks: number;
  seconds: number; usd: number; rateCard: string | null; words: number; summarySha256: string | null; summary: string | null;
  /** The extract-then-write run's rows only: which ask was sent, and the list the model wrote before its summary, by size and hash. */
  askSha256?: string; findingsLines?: number | null; findingsSha256?: string | null;
}

export interface GradeRow {
  runId: string; at: string; paper: string; summarySha256: string; control: boolean; ok: boolean; reason: string | null;
  modelReturned: string | null; inputTokens: number; cacheWriteTokens: number; cacheReadTokens: number; outputTokens: number; seconds: number; usd: number;
  unsupported: { claim: string; kind: "contradicted" | "not-found"; why: string }[]; conveyed: Record<string, boolean>;
}

export interface ConclusionsFile {
  model: string; effort: string; madeAt: string; usd: number;
  papers: Record<string, { conclusions: (Conclusion & { quoteFound: boolean })[] }>;
}

export const readRows = async <T>(path: string): Promise<T[]> =>
  existsSync(path) ? (await readFile(path, "utf8")).split("\n").filter(Boolean).map((line) => JSON.parse(line) as T) : [];

const keyFromFile = async (): Promise<string | undefined> => {
  const path = process.env.SUMMARIZING_TRIAL_ANTHROPIC_ENV;
  if (!path) return undefined;
  const line = (await readFile(path, "utf8")).split("\n").find((l) => l.trim().startsWith("ANTHROPIC_API_KEY="));
  const value = line?.slice(line.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "");
  if (!value) throw new Error("the file SUMMARIZING_TRIAL_ANTHROPIC_ENV names has no ANTHROPIC_API_KEY line");
  return value;
};

const clientOf = async (): Promise<Anthropic> => {
  const apiKey = await keyFromFile();
  // No retry inside the SDK: an attempt that fails is a row, and running the step again makes the next attempt.
  return new Anthropic({ baseURL: API, maxRetries: 0, ...(apiKey !== undefined ? { apiKey } : {}) });
};

const loadTexts = async (dir: string): Promise<Map<PaperId, string>> => {
  const texts = new Map<PaperId, string>();
  for (const paper of PAPERS) {
    const text = await readFile(join(dir, paper.id, "cloudflare", "output.md"), "utf8");
    const bytes = Buffer.byteLength(text, "utf8");
    if (sha256(text) !== paper.sha256 || bytes !== paper.bytes) throw new Error(`${paper.id}: the text in ${dir} is not the one the trial fixed (hash or length differs)`);
    texts.set(paper.id, text);
  }
  return texts;
};

/** A reason short enough to keep and free of anything a request carried. */
const reasonOf = (error: unknown): string =>
  error instanceof Anthropic.APIError ? `api ${error.status ?? "no-status"} ${error.name}` : error instanceof Error ? error.name : "unknown";

const textOf = (message: Anthropic.Message): string => message.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("").trim();

const pool = async <T>(items: readonly T[], width: number, work: (item: T) => Promise<void>): Promise<void> => {
  const queue = [...items];
  await Promise.all(Array.from({ length: Math.min(width, queue.length) }, async () => {
    for (let next = queue.shift(); next !== undefined; next = queue.shift()) await work(next);
  }));
};

const spent = async (): Promise<number> => {
  const conclusions = existsSync(CONCLUSIONS) ? (JSON.parse(await readFile(CONCLUSIONS, "utf8")) as ConclusionsFile).usd : 0;
  const rows = [...(await readRows<SummaryRow>(SUMMARIES)), ...(await readRows<GradeRow>(GRADES))];
  return conclusions + rows.reduce((sum, row) => sum + row.usd, 0);
};

const summarizeOnce = async (client: Anthropic, runId: string, arm: Arm, paper: PaperId, repeat: number, text: string, scratch: string | undefined): Promise<SummaryRow> => {
  const started = Date.now();
  const base = {
    runId, at: new Date().toISOString(), paper, arm: arm.id, repeat, modelSent: arm.model,
    thinkingSent: arm.thinking?.type ?? null, effortSent: arm.effort ?? null, ...(arm.ask ? { askSha256: sha256(askOf(arm)) } : {})
  };
  try {
    const message = await client.messages
      .stream({
        model: arm.model,
        max_tokens: MOST_TOKENS,
        system: SUMMARY_SYSTEM,
        messages: [{ role: "user", content: messageOf(arm, text) }],
        ...(arm.thinking ? { thinking: arm.thinking } : {}),
        ...(arm.effort ? { output_config: { effort: arm.effort } } : {})
      })
      .finalMessage();
    const seconds = (Date.now() - started) / 1000;
    const reply = textOf(message);
    // A two-part reply is taken apart here. Only the summary goes on to the row and the grader; the list stays in scratch.
    const parts = arm.ask ? twoParts(reply) : null;
    const summary = arm.ask ? (parts?.summary ?? "") : reply;
    if (arm.ask && scratch) await writeFile(join(scratch, `${paper}-${arm.id}-r${repeat}-${runId.slice(0, 8)}.txt`), reply);
    const usage = { inputTokens: message.usage.input_tokens, outputTokens: message.usage.output_tokens };
    const stopped = message.stop_reason === "end_turn";
    const ok = stopped && summary.length > 0;
    return {
      ...base, ...(arm.ask ? { findingsLines: parts ? parts.findings.split("\n").filter((l) => l.trim()).length : null, findingsSha256: parts ? sha256(parts.findings) : null } : {}),
      ok, reason: ok ? null : !stopped ? `stopped: ${message.stop_reason ?? "unknown"}` : arm.ask ? "the reply was not a list and then a summary" : "stopped: end_turn", modelReturned: message.model, stopReason: message.stop_reason,
      ...usage, thinkingTokens: message.usage.output_tokens_details?.thinking_tokens ?? null,
      thinkingBlocks: message.content.filter((b) => b.type === "thinking" || b.type === "redacted_thinking").length,
      seconds, ...priceOf(arm.model, usage), words: wordsIn(summary), summarySha256: summary ? sha256(summary) : null, summary: summary || null
    };
  } catch (error) {
    return {
      ...base, ok: false, reason: reasonOf(error), modelReturned: null, stopReason: null, inputTokens: 0, outputTokens: 0, thinkingTokens: null,
      thinkingBlocks: 0, seconds: (Date.now() - started) / 1000, usd: 0, rateCard: null, words: 0, summarySha256: null, summary: null
    };
  }
};

/** The paper goes first and is held for an hour, so the grader reads it once and every later call for that paper reads the copy. */
const graderCall = async (client: Anthropic, paperText: string, ask: string, schema: Record<string, unknown>): Promise<Anthropic.Message> =>
  client.messages
    .stream({
      model: GRADER.model,
      max_tokens: MOST_TOKENS,
      system: GRADER_SYSTEM,
      thinking: { type: "adaptive" },
      output_config: { effort: GRADER.effort, format: { type: "json_schema", schema } },
      messages: [{
        role: "user",
        content: [
          { type: "text", text: `<paper>\n${paperText}\n</paper>`, cache_control: { type: "ephemeral", ttl: "1h" } },
          { type: "text", text: ask }
        ]
      }]
    })
    .finalMessage();

const graderUsage = (message: Anthropic.Message) => {
  const usage = {
    inputTokens: message.usage.input_tokens, outputTokens: message.usage.output_tokens,
    cacheWriteTokens: message.usage.cache_creation_input_tokens ?? 0, cacheReadTokens: message.usage.cache_read_input_tokens ?? 0
  };
  return { ...usage, usd: priceOf(GRADER.model, usage).usd };
};

const main = async (): Promise<void> => {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { texts: { type: "string" }, scratch: { type: "string" }, arms: { type: "string" }, cap: { type: "string", default: "40" }, count: { type: "boolean", default: false } }
  });
  const step = positionals[0];
  if (!values.texts) throw new Error("--texts <dir> is needed: the spike's kept work directory");
  const texts = await loadTexts(values.texts);
  const cap = Number(values.cap);
  const runId = randomUUID();
  await mkdir(RESULTS, { recursive: true });
  const underCap = async (): Promise<boolean> => {
    const total = await spent();
    if (total > cap) console.error(`stopped: $${total.toFixed(2)} spent, over the cap of $${cap}`);
    return total <= cap;
  };

  if (step === "plan") {
    const client = values.count ? await clientOf() : undefined;
    for (const paper of PAPERS) {
      const text = texts.get(paper.id) ?? "";
      const counted = client ? (await client.messages.countTokens({ model: "claude-haiku-5-5", system: SUMMARY_SYSTEM, messages: [{ role: "user", content: summaryMessage(text) }] })).input_tokens : null;
      console.log(`${paper.id}  ${paper.bytes} bytes  sha256 ${paper.sha256}  ${counted === null ? `about ${Math.round(text.length / 3.1)} tokens (estimate)` : `${counted} tokens (counted)`}`);
    }
    console.log(`summaries: ${PAPERS.length * ARMS.length * REPEATS} calls; grading: ${PAPERS.length * ARMS.length * REPEATS + CONTROLS.length} calls; conclusions: ${PAPERS.length} calls`);
    return;
  }

  const client = await clientOf();

  if (step === "conclusions") {
    if (existsSync(CONCLUSIONS)) throw new Error("the conclusions are already fixed; they are not made twice");
    if (!values.scratch) throw new Error("--scratch <dir> is needed: where the quoted passages are kept, outside the repository");
    await mkdir(values.scratch, { recursive: true });
    const file: ConclusionsFile = { model: GRADER.model, effort: GRADER.effort, madeAt: new Date().toISOString(), usd: 0, papers: {} };
    for (const paper of PAPERS) {
      const text = texts.get(paper.id) ?? "";
      const message = await graderCall(client, text, CONCLUSIONS_ASK, CONCLUSIONS_SCHEMA);
      const parsed = JSON.parse(textOf(message)) as { conclusions: { statement: string; quote: string }[] };
      await writeFile(join(values.scratch, `${paper.id}-conclusions-with-quotes.json`), JSON.stringify(parsed, null, 2));
      file.usd += graderUsage(message).usd;
      file.papers[paper.id] = {
        conclusions: parsed.conclusions.map((c, i) => ({ id: `c${i + 1}`, statement: c.statement, quoteFound: quoteOffset(text, c.quote) >= 0 }))
      };
      console.log(`${paper.id}: ${parsed.conclusions.length} conclusions, ${file.papers[paper.id]?.conclusions.filter((c) => !c.quoteFound).length ?? 0} with a passage not found in the text`);
    }
    await writeFile(CONCLUSIONS, `${JSON.stringify(file, null, 2)}\n`);
    console.log(`sha256 of conclusions.json: ${sha256(await readFile(CONCLUSIONS, "utf8"))}`);
    return;
  }

  if (step === "summarize") {
    if (!existsSync(CONCLUSIONS)) throw new Error("fix the conclusions first: no arm runs before them");
    // Without --arms it is the first run's five. The extract-then-write run names its own, so no first-run cell is tried again.
    const arms = values.arms === undefined ? ARMS : values.arms.split(",").map((id) => {
      const arm = ALL_ARMS.find((a) => a.id === id);
      if (!arm) throw new Error(`no arm named ${id}`);
      return arm;
    });
    if (arms.some((arm) => arm.ask) && !values.scratch) throw new Error("--scratch <dir> is needed: where each two-part reply is kept whole, outside the repository");
    if (values.scratch) await mkdir(values.scratch, { recursive: true });
    for (let repeat = 1; repeat <= REPEATS; repeat += 1) {
      for (const paper of PAPERS) {
        if (!(await underCap())) return;
        const done = new Set((await readRows<SummaryRow>(SUMMARIES)).filter((r) => r.ok).map((r) => `${r.paper} ${r.arm} ${r.repeat}`));
        const todo = arms.filter((arm) => !done.has(`${paper.id} ${arm.id} ${repeat}`));
        // A run's arms read one paper at the same moment, so a repeat's rows are paired in time as well as in text.
        const rows = await Promise.all(todo.map((arm) => summarizeOnce(client, runId, arm, paper.id, repeat, texts.get(paper.id) ?? "", values.scratch)));
        for (const row of rows) {
          await appendFile(SUMMARIES, `${JSON.stringify(row)}\n`);
          console.log(`r${repeat} ${paper.id} ${row.arm}: ${row.ok ? `${row.words} words, ${row.thinkingTokens ?? "?"} thinking tokens, ${row.seconds.toFixed(1)} s` : row.reason}`);
        }
      }
    }
    return;
  }

  if (step === "grade") {
    const fixed = JSON.parse(await readFile(CONCLUSIONS, "utf8")) as ConclusionsFile;
    const summaries = (await readRows<SummaryRow>(SUMMARIES)).filter((r) => r.ok && r.summary !== null);
    for (const paper of PAPERS) {
      if (!(await underCap())) return;
      const graded = new Set((await readRows<GradeRow>(GRADES)).filter((r) => r.ok && r.paper === paper.id).map((r) => r.summarySha256));
      const control = CONTROLS.find((c) => c.paper === paper.id);
      // The grader is handed words only. The order is by the words' own hash, which says nothing of the arm.
      const waiting = new Map<string, { summary: string; control: boolean }>();
      for (const row of summaries.filter((r) => r.paper === paper.id)) waiting.set(row.summarySha256 ?? "", { summary: row.summary ?? "", control: false });
      if (control) waiting.set(sha256(control.summary), { summary: control.summary, control: true });
      const todo = [...waiting.entries()].filter(([hash]) => !graded.has(hash)).sort(([a], [b]) => a.localeCompare(b));
      const conclusions = fixed.papers[paper.id]?.conclusions ?? [];
      const gradeOne = async ([hash, item]: [string, { summary: string; control: boolean }]): Promise<void> => {
        const started = Date.now();
        const base = { runId, at: new Date().toISOString(), paper: paper.id, summarySha256: hash, control: item.control };
        let row: GradeRow;
        try {
          const message = await graderCall(client, texts.get(paper.id) ?? "", gradeAsk(conclusions, item.summary), GRADE_SCHEMA);
          const parsed = JSON.parse(textOf(message)) as { unsupported: GradeRow["unsupported"]; conclusions: { id: string; conveyed: boolean }[] };
          const conveyed = Object.fromEntries(parsed.conclusions.map((c) => [c.id, c.conveyed]));
          const complete = conclusions.every((c) => typeof conveyed[c.id] === "boolean");
          row = {
            ...base, ok: complete, reason: complete ? null : "a conclusion was left unmarked", modelReturned: message.model, ...graderUsage(message),
            seconds: (Date.now() - started) / 1000, unsupported: parsed.unsupported, conveyed
          };
        } catch (error) {
          row = { ...base, ok: false, reason: reasonOf(error), modelReturned: null, inputTokens: 0, cacheWriteTokens: 0, cacheReadTokens: 0, outputTokens: 0, seconds: (Date.now() - started) / 1000, usd: 0, unsupported: [], conveyed: {} };
        }
        await appendFile(GRADES, `${JSON.stringify(row)}\n`);
        console.log(`${paper.id} ${hash.slice(0, 8)}: ${row.ok ? `${row.unsupported.length} unsupported, ${Object.values(row.conveyed).filter((v) => !v).length} missed` : row.reason}`);
      };
      // The first call writes the paper to the cache; the rest read it.
      const [first, ...rest] = todo;
      if (first) await gradeOne(first);
      await pool(rest, 4, gradeOne);
    }
    return;
  }

  throw new Error("a step is needed: plan, conclusions, summarize or grade");
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : "failed");
    process.exitCode = 1;
  });
}
