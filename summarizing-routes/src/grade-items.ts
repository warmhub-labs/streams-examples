/**
 * Marks summaries that something else wrote, with the routes trial's prompts unchanged.
 *
 *   tsx summarizing-routes/src/grade-items.ts --items <dir> --out <dir> --cap <usd> [--graders neon,opus-5]
 *
 * Gemini 4 Neon is the default grader, as selected on 1 December 2026. Across the trial's eighteen arms the two
 * graders ordered the writers alike on conclusions conveyed, Neon about 20 points lower throughout, and Neon
 * alone found nearly all the unsupported statements either found.
 *
 * `<dir>/items.json` is a list of `{ id, kind, summary, textFile }`; each text is a file beside it. Rows go to
 * `<out>/rows.jsonl`, one for every attempt, and a call is not made once the rows reach the cap. A step that
 * stopped is run again as it was. Texts, and the passages a grader copies from them, stay in those folders:
 * nothing here writes to the repository or to a graph.
 */
import { existsSync } from "node:fs";
import { appendFile, mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { CONCLUSIONS_ASK, CONCLUSIONS_SCHEMA, GRADER_SYSTEM, GRADE_SCHEMA, gradeAsk, quoteOffset } from "../../summarizing-trial/src/trial.js";
import { call } from "./calls.js";
import { GRADERS as BOTH, MOST_ATTEMPTS, conclusionId } from "./plan.js";

interface Item { id: string; kind: string; summary: string; textFile: string }
interface Listed { id: string; statement: string; quoteFound: boolean }
interface Row {
  step: "conclusions" | "grade"; grader: string; item: string; at: string; ok: boolean; reason: string | null; usd: number; seconds: number;
  conclusions?: Listed[];
  conveyed?: Record<string, boolean>;
  unsupported?: { claim: string; kind: string; why: string }[];
}

const { values } = parseArgs({ options: { items: { type: "string" }, out: { type: "string" }, cap: { type: "string" }, graders: { type: "string" } } });
if (!values.items || !values.out || !values.cap) throw new Error("--items <dir> --out <dir> --cap <usd>");
const cap = Number(values.cap);
const wanted = (values.graders ?? "neon").split(",");
const GRADERS = BOTH.filter((g) => wanted.includes(g.id));
if (GRADERS.length !== wanted.length) throw new Error(`--graders: ${BOTH.map((g) => g.id).join(" or ")}`);
const rowsPath = join(values.out, "rows.jsonl");
await mkdir(values.out, { recursive: true });

const rows = async (): Promise<Row[]> =>
  existsSync(rowsPath) ? (await readFile(rowsPath, "utf8")).split("\n").filter(Boolean).map((line) => JSON.parse(line) as Row) : [];
const spent = async (): Promise<number> => (await rows()).reduce((sum, row) => sum + row.usd, 0);
const keep = (row: Row): Promise<void> => appendFile(rowsPath, `${JSON.stringify(row)}\n`);

const parsed = <T>(text: string): T | null => {
  try { return JSON.parse(text) as T; } catch { return null; }
};

const items = JSON.parse(await readFile(join(values.items, "items.json"), "utf8")) as Item[];

for (const item of items) {
  const text = await readFile(join(values.items, item.textFile), "utf8");
  // Each grader's own list first, made without the summary in front of it.
  for (const grader of GRADERS) {
    for (let attempt = 1; attempt <= MOST_ATTEMPTS; attempt += 1) {
      if ((await rows()).some((r) => r.step === "conclusions" && r.grader === grader.id && r.item === item.id && r.ok)) break;
      if ((await spent()) >= cap) throw new Error(`cap of US$${cap} reached`);
      const reply = await call(grader, { system: GRADER_SYSTEM, paper: text, ask: CONCLUSIONS_ASK, schema: CONCLUSIONS_SCHEMA, holdPaper: true });
      const found = parsed<{ conclusions?: { statement: string; quote: string }[] }>(reply.text)?.conclusions ?? [];
      const ok = reply.ok && found.length > 0;
      await keep({
        step: "conclusions", grader: grader.id, item: item.id, at: new Date().toISOString(), ok, reason: ok ? null : reply.reason ?? "no list", usd: reply.usd, seconds: reply.seconds,
        conclusions: found.map((c, index) => ({ id: conclusionId(grader.id, index), statement: c.statement, quoteFound: quoteOffset(text, c.quote) >= 0 }))
      });
      console.log(`${item.id} ${grader.id} list: ${ok ? `${found.length} conclusions` : `FAILED ${reply.reason ?? "no list"}`}`);
    }
  }
  const lists = (await rows()).filter((r) => r.step === "conclusions" && r.item === item.id && r.ok);
  if (GRADERS.some((g) => !lists.some((r) => r.grader === g.id))) { console.log(`${item.id}: a list is missing; not marked`); continue; }
  const all = GRADERS.flatMap((g) => lists.find((r) => r.grader === g.id)?.conclusions ?? []);
  for (const grader of GRADERS) {
    for (let attempt = 1; attempt <= MOST_ATTEMPTS; attempt += 1) {
      if ((await rows()).some((r) => r.step === "grade" && r.grader === grader.id && r.item === item.id && r.ok)) break;
      if ((await spent()) >= cap) throw new Error(`cap of US$${cap} reached`);
      const reply = await call(grader, { system: GRADER_SYSTEM, paper: text, ask: gradeAsk(all, item.summary), schema: GRADE_SCHEMA, holdPaper: true });
      const marks = parsed<{ unsupported?: Row["unsupported"]; conclusions?: { id: string; conveyed: boolean }[] }>(reply.text);
      const conveyed = Object.fromEntries((marks?.conclusions ?? []).map((c) => [c.id, c.conveyed]));
      const ok = reply.ok && all.every((c) => c.id in conveyed);
      await keep({
        step: "grade", grader: grader.id, item: item.id, at: new Date().toISOString(), ok, reason: ok ? null : reply.reason ?? "a conclusion was left unmarked", usd: reply.usd, seconds: reply.seconds,
        conveyed, unsupported: marks?.unsupported ?? []
      });
      console.log(`${item.id} ${grader.id} marks: ${ok ? `${Object.values(conveyed).filter(Boolean).length}/${all.length} conveyed, ${(marks?.unsupported ?? []).length} unsupported` : `FAILED ${reply.reason ?? "unmarked"}`}`);
    }
  }
}
console.log(`spent US$${(await spent()).toFixed(2)}`);
