/**
 * The routes trial's steps. Each does only what is not yet in the rows, so a step that stops can be run again.
 *
 *   tsx summarizing-routes/src/run.ts papers --listings <dir> --famous <dir> --texts <dir>
 *   tsx summarizing-routes/src/run.ts key
 *   tsx summarizing-routes/src/run.ts smoke
 *   tsx summarizing-routes/src/run.ts conclusions --texts <dir> --scratch <dir>
 *   tsx summarizing-routes/src/run.ts summarize --texts <dir> [--arms a,b]
 *   tsx summarizing-routes/src/run.ts check --texts <dir>
 *   tsx summarizing-routes/src/run.ts grade --texts <dir> [--graders a,b]
 *
 * `--texts` is a directory outside the repository holding one `<id>.md` a paper. Paper texts, and the passages a
 * grader copies from them, are never committed. It writes to no graph and reads none.
 */
import { existsSync } from "node:fs";
import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { liveTextSourceReader } from "@warmhub/streams-kit";
import { CONCLUSIONS_ASK, CONCLUSIONS_SCHEMA, GRADER_SYSTEM, GRADE_SCHEMA, SUMMARY_SYSTEM, gradeAsk, quoteOffset, sha256, wordsIn } from "../../summarizing-trial/src/trial.js";
import { call, cloudflareAccount, openRouterKeyState, type Reply } from "./calls.js";
import {
  ASKS, CAP_USD, CHECKED_WRITERS, CHECKER, CHECKER_SYSTEM, CONTROLS, FAMOUS_PAPERS, FRESH_RULE, GRADERS, LATER_WRITERS, MOST_ATTEMPTS, REPEATS, WRITERS, candidatesOf, checkedId, checkerAsk,
  conclusionId, wantedIn, writerMessage, type Conclusion, type Listed, type Paper, type Target
} from "./plan.js";

const HERE = dirname(fileURLToPath(import.meta.url));
export const RESULTS = join(HERE, "..", "results");
const PAPERS = join(RESULTS, "papers.json");
const CONCLUSIONS = join(RESULTS, "conclusions.json");
const SUMMARIES = join(RESULTS, "summaries.jsonl");
const GRADES = join(RESULTS, "grades.jsonl");
const SMOKE = join(RESULTS, "smoke.jsonl");
const TRIAL_CONCLUSIONS = join(HERE, "..", "..", "summarizing-trial", "results", "conclusions.json");

type Counted = Omit<Reply, "text">;

export interface SummaryRow extends Counted {
  runId: string; at: string; paper: string; arm: string; repeat: number; route: string; modelSent: string; effortSent: string | null; askSha256: string;
  words: number; summarySha256: string | null; summary: string | null;
  /** A checked arm's rows only: the writer's summary it was handed, and whether the checker changed it. */
  fromSha256?: string; changed?: boolean;
}

export interface GradeRow extends Counted {
  runId: string; at: string; grader: string; paper: string; summarySha256: string; control: boolean;
  unsupported: { claim: string; kind: "contradicted" | "not-found"; why: string }[]; conveyed: Record<string, boolean>;
}

export interface PapersFile {
  listedAt: string; rule: typeof FRESH_RULE; papers: Paper[];
  passedOver: { id: string; slot: string; why: string }[];
}

export interface ConclusionsFile {
  /** By paper, then by the grader whose list it is. */
  papers: Record<string, Record<string, (Conclusion & { quoteFound: boolean })[]>>;
  calls: (Counted & { grader: string; paper: string; at: string })[];
}

export const readRows = async <T>(path: string): Promise<T[]> =>
  existsSync(path) ? (await readFile(path, "utf8")).split("\n").filter(Boolean).map((line) => JSON.parse(line) as T) : [];

export const readJson = async <T>(path: string, otherwise: T): Promise<T> => (existsSync(path) ? (JSON.parse(await readFile(path, "utf8")) as T) : otherwise);

const counted = (reply: Reply): Counted => {
  const { text: _text, ...rest } = reply;
  return rest;
};

const pool = async <T>(items: readonly T[], width: number, work: (item: T) => Promise<void>): Promise<void> => {
  const queue = [...items];
  await Promise.all(Array.from({ length: Math.min(width, queue.length) }, async () => {
    for (let next = queue.shift(); next !== undefined; next = queue.shift()) await work(next);
  }));
};

/** What every row so far has cost, on every route. */
const spentSoFar = async (): Promise<number> => {
  const rows = [...(await readRows<{ usd: number }>(SUMMARIES)), ...(await readRows<{ usd: number }>(GRADES)), ...(await readRows<{ usd: number }>(SMOKE))];
  const conclusions = (await readJson<ConclusionsFile>(CONCLUSIONS, { papers: {}, calls: [] })).calls;
  return [...rows, ...conclusions].reduce((sum, row) => sum + row.usd, 0);
};

/** A running total a step checks before each call, so a cap is a property of the runner and not of one route's key. */
const budget = async (cap: number): Promise<{ add: (usd: number) => void; left: () => boolean; total: () => number }> => {
  let total = await spentSoFar();
  return { add: (usd) => { total += usd; }, left: () => total < cap, total: () => total };
};

const loadPapers = async (): Promise<Paper[]> => {
  const file = await readJson<PapersFile | null>(PAPERS, null);
  if (!file) throw new Error("no results/papers.json: run the papers step first");
  return file.papers;
};

const loadTexts = async (dir: string, papers: readonly Paper[]): Promise<Map<string, string>> => {
  const texts = new Map<string, string>();
  for (const paper of papers) {
    const text = await readFile(join(dir, `${paper.id}.md`), "utf8");
    if (sha256(text) !== paper.sha256 || Buffer.byteLength(text, "utf8") !== paper.bytes) throw new Error(`${paper.id}: the text in ${dir} is not the one fixed in papers.json`);
    texts.set(paper.id, text);
  }
  return texts;
};

// ---------------------------------------------------------------------------------------------------------------

const entriesOf = (xml: string): Listed[] =>
  [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].flatMap((entry) => {
    const body = entry[1] ?? "";
    const id = /<id>[^<]*\/abs\/([^<]+)<\/id>/.exec(body)?.[1];
    const primary = /<arxiv:primary_category[^>]*term="([^"]+)"/.exec(body)?.[1];
    const title = /<title>([\s\S]*?)<\/title>/.exec(body)?.[1]?.replace(/\s+/g, " ").trim();
    return id && primary && title ? [{ id, primary, title }] : [];
  });

const papersStep = async (listings: string, famous: string, texts: string): Promise<void> => {
  if (existsSync(PAPERS)) throw new Error("results/papers.json exists: the papers are already fixed");
  await mkdir(texts, { recursive: true });
  const papers: Paper[] = [];
  for (const paper of FAMOUS_PAPERS) {
    const text = await readFile(join(famous, paper.id, "cloudflare", "output.md"), "utf8");
    if (sha256(text) !== paper.sha256) throw new Error(`${paper.id}: not the text the first trial fixed`);
    await writeFile(join(texts, `${paper.id}.md`), text);
    papers.push({ id: paper.id, locator: paper.locator, group: "famous", bytes: paper.bytes, sha256: paper.sha256 });
  }
  const byCategory: Record<string, Listed[]> = {};
  for (const category of FRESH_RULE.categories) byCategory[category] = entriesOf(await readFile(join(listings, `arxiv-${category}.xml`), "utf8"));
  const slots = candidatesOf(byCategory, entriesOf(await readFile(join(listings, "arxiv-survey.xml"), "utf8")));
  const read = liveTextSourceReader(await cloudflareAccount());
  const passedOver: PapersFile["passedOver"] = [];
  const chosen = new Set<string>();
  for (const { slot, candidates } of slots) {
    let taken = 0;
    for (const candidate of candidates) {
      if (taken >= wantedIn(slot)) break;
      if (chosen.has(candidate.id)) continue;
      const locator = `https://arxiv.org/abs/${candidate.id}`;
      const source = await read({ providerKey: "arxiv", canonicalLocator: locator });
      const why = !source.ok ? ("later" in source ? source.later : source.blockedBy)
        : source.thin || source.sourceCut ? "thin or cut"
        : source.text.length < FRESH_RULE.leastCharacters ? "under the least length"
        : source.text.length > FRESH_RULE.mostCharacters ? "over the most length" : null;
      if (why !== null || !source.ok) {
        passedOver.push({ id: candidate.id, slot, why: why ?? "not read" });
        console.log(`${slot}: passed over ${candidate.id} (${why ?? "not read"})`);
        continue;
      }
      const id = `arxiv-${candidate.id.replace(/v\d+$/, "")}`;
      await writeFile(join(texts, `${id}.md`), source.text);
      papers.push({ id, locator, group: "fresh", bytes: Buffer.byteLength(source.text, "utf8"), sha256: sha256(source.text) });
      chosen.add(candidate.id);
      taken += 1;
      console.log(`${slot}: took ${candidate.id}, ${source.text.length} characters`);
    }
    if (taken < wantedIn(slot)) throw new Error(`${slot}: the saved listing ran out before ${wantedIn(slot)} papers were found`);
  }
  await mkdir(RESULTS, { recursive: true });
  const file: PapersFile = { listedAt: "2026-11-30", rule: FRESH_RULE, papers, passedOver };
  await writeFile(PAPERS, `${JSON.stringify(file, null, 2)}\n`);
  console.log(`fixed ${papers.length} papers; ${passedOver.length} passed over`);
};

// ---------------------------------------------------------------------------------------------------------------

/** One call to every distinct target, on three made-up sentences, to see that each route answers and names itself. */
const smokeStep = async (): Promise<void> => {
  const targets = new Map<string, Target>();
  for (const t of [...WRITERS, CHECKER, ...GRADERS]) targets.set(`${t.route} ${t.model} ${t.provider ?? ""} ${t.effort ?? ""}`, { route: t.route, model: t.model, ...(t.provider ? { provider: t.provider } : {}), ...(t.effort ? { effort: t.effort } : {}) });
  const paper = "This note reports one made-up measurement. A kettle holding one litre of water took four minutes to boil. The authors state no other result.";
  await mkdir(RESULTS, { recursive: true });
  for (const target of targets.values()) {
    const reply = await call(target, { system: "You answer in one short sentence.", paper, ask: "How long did the kettle take to boil?" });
    await appendFile(SMOKE, `${JSON.stringify({ at: new Date().toISOString(), ...target, ...counted(reply), answerWords: wordsIn(reply.text) })}\n`);
    console.log(`${target.route} ${target.model}${target.effort ? ` ${target.effort}` : ""}: ${reply.ok ? "ok" : `FAILED ${reply.reason}`} | model ${reply.modelReturned} | host ${reply.providerReturned} | in ${reply.inputTokens} out ${reply.outputTokens} thought ${reply.reasoningTokens} | ${reply.seconds.toFixed(1)}s | US$${reply.usd.toFixed(5)} (${reply.usdSource})`);
  }
};

// ---------------------------------------------------------------------------------------------------------------

const conclusionsStep = async (texts: Map<string, string>, papers: readonly Paper[], scratch: string, cap: number): Promise<void> => {
  await mkdir(scratch, { recursive: true });
  const file = await readJson<ConclusionsFile>(CONCLUSIONS, { papers: {}, calls: [] });
  const earlier = await readJson<{ papers: Record<string, { conclusions: (Conclusion & { quoteFound: boolean })[] }> }>(TRIAL_CONCLUSIONS, { papers: {} });
  const money = await budget(cap);
  const save = (): Promise<void> => writeFile(CONCLUSIONS, `${JSON.stringify(file, null, 2)}\n`);
  for (const grader of GRADERS) {
    await pool(papers, 3, async (paper) => {
      const lists = (file.papers[paper.id] ??= {});
      if (lists[grader.id]) return;
      // The first trial's lists, made by this same grader before any arm ran, stand for its six papers.
      const kept = grader.id === "opus-5" ? earlier.papers[paper.id]?.conclusions : undefined;
      if (kept) {
        lists[grader.id] = kept.map((c, index) => ({ id: conclusionId(grader.id, index), statement: c.statement, quoteFound: c.quoteFound }));
        return save();
      }
      if (!money.left()) return;
      const text = texts.get(paper.id) ?? "";
      const reply = await call(grader, { system: GRADER_SYSTEM, paper: text, ask: CONCLUSIONS_ASK, schema: CONCLUSIONS_SCHEMA, holdPaper: true });
      money.add(reply.usd);
      file.calls.push({ grader: grader.id, paper: paper.id, at: new Date().toISOString(), ...counted(reply) });
      let parsed: { conclusions?: { statement: string; quote: string }[] } = {};
      try { parsed = JSON.parse(reply.text) as typeof parsed; } catch { /* counted as a failed call below */ }
      const found = parsed.conclusions ?? [];
      if (reply.ok && found.length >= 3) {
        lists[grader.id] = found.map((c, index) => ({ id: conclusionId(grader.id, index), statement: c.statement, quoteFound: quoteOffset(text, c.quote) >= 0 }));
        // The copied passages stay outside the repository.
        await writeFile(join(scratch, `conclusions-${grader.id}-${paper.id}.json`), JSON.stringify(found, null, 2));
      }
      console.log(`${grader.id} ${paper.id}: ${lists[grader.id] ? `${found.length} conclusions` : `FAILED ${reply.reason ?? "no list"}`}`);
      return save();
    });
  }
  await save();
  console.log(`conclusions: US$${money.total().toFixed(2)} spent in all`);
};

// ---------------------------------------------------------------------------------------------------------------

const summarizeStep = async (texts: Map<string, string>, papers: readonly Paper[], armIds: readonly string[] | null, cap: number, width: number): Promise<void> => {
  const runId = sha256(new Date().toISOString()).slice(0, 12);
  const money = await budget(cap);
  const arms = [...WRITERS, ...LATER_WRITERS].filter((arm) => armIds === null || armIds.includes(arm.id));
  for (let attempt = 1; attempt <= MOST_ATTEMPTS; attempt += 1) {
    const rows = await readRows<SummaryRow>(SUMMARIES);
    const todo = arms.flatMap((arm) => papers.flatMap((paper) => Array.from({ length: arm.feasibility ? 1 : REPEATS }, (_, i) => ({ arm, paper, repeat: i + 1 }))))
      .filter(({ arm, paper, repeat }) => {
        const mine = rows.filter((r) => r.arm === arm.id && r.paper === paper.id && r.repeat === repeat);
        return !mine.some((r) => r.ok) && mine.length < MOST_ATTEMPTS;
      });
    if (todo.length === 0) break;
    console.log(`summarize, pass ${attempt}: ${todo.length} to make`);
    await pool(todo, width, async ({ arm, paper, repeat }) => {
      if (!money.left()) return;
      const reply = await call(arm, { system: SUMMARY_SYSTEM, paper: texts.get(paper.id) ?? "", ask: ASKS[arm.ask] });
      money.add(reply.usd);
      const row: SummaryRow = {
        runId, at: new Date().toISOString(), paper: paper.id, arm: arm.id, repeat, route: arm.route, modelSent: arm.model, effortSent: arm.effort ?? null,
        askSha256: sha256(writerMessage(arm.ask, "")), ...counted(reply), words: wordsIn(reply.text), summarySha256: reply.ok ? sha256(reply.text) : null, summary: reply.ok ? reply.text : null
      };
      await appendFile(SUMMARIES, `${JSON.stringify(row)}\n`);
      if (!reply.ok) console.log(`  ${arm.id} ${paper.id} r${repeat}: FAILED ${reply.reason}`);
    });
    if (!money.left()) { console.log(`stopped at the cap: US$${money.total().toFixed(2)}`); break; }
  }
  console.log(`summarize: US$${money.total().toFixed(2)} spent in all`);
};

const checkStep = async (texts: Map<string, string>, papers: readonly Paper[], cap: number): Promise<void> => {
  const runId = sha256(new Date().toISOString()).slice(0, 12);
  const money = await budget(cap);
  for (let attempt = 1; attempt <= MOST_ATTEMPTS; attempt += 1) {
    const rows = await readRows<SummaryRow>(SUMMARIES);
    const todo = CHECKED_WRITERS.flatMap((writer) => rows.filter((r) => r.arm === writer && r.ok && r.summary !== null).filter((written) => {
      const mine = rows.filter((r) => r.arm === checkedId(writer) && r.paper === written.paper && r.repeat === written.repeat);
      return !mine.some((r) => r.ok) && mine.length < MOST_ATTEMPTS;
    }));
    if (todo.length === 0) break;
    console.log(`check, pass ${attempt}: ${todo.length} to check`);
    // A paper at a time, so the checker's held copy of the paper is read by the calls that follow the first.
    await pool(papers, 3, async (paper) => {
      for (const written of todo.filter((w) => w.paper === paper.id)) {
        if (!money.left()) return;
        const reply = await call(CHECKER, { system: CHECKER_SYSTEM, paper: texts.get(paper.id) ?? "", ask: checkerAsk(written.summary ?? ""), holdPaper: true });
        money.add(reply.usd);
        const row: SummaryRow = {
          runId, at: new Date().toISOString(), paper: paper.id, arm: checkedId(written.arm), repeat: written.repeat, route: CHECKER.route, modelSent: CHECKER.model, effortSent: CHECKER.effort ?? null,
          askSha256: sha256(checkerAsk("")), ...counted(reply), words: wordsIn(reply.text), summarySha256: reply.ok ? sha256(reply.text) : null, summary: reply.ok ? reply.text : null,
          fromSha256: written.summarySha256 ?? "", changed: reply.ok ? reply.text !== written.summary : false
        };
        await appendFile(SUMMARIES, `${JSON.stringify(row)}\n`);
        if (!reply.ok) console.log(`  ${row.arm} ${paper.id} r${written.repeat}: FAILED ${reply.reason}`);
      }
    });
    if (!money.left()) { console.log(`stopped at the cap: US$${money.total().toFixed(2)}`); break; }
  }
  console.log(`check: US$${money.total().toFixed(2)} spent in all`);
};

// ---------------------------------------------------------------------------------------------------------------

const gradeStep = async (texts: Map<string, string>, papers: readonly Paper[], graderIds: readonly string[] | null, cap: number, mostRepeat: number): Promise<void> => {
  const runId = sha256(new Date().toISOString()).slice(0, 12);
  const money = await budget(cap);
  const conclusions = (await readJson<ConclusionsFile>(CONCLUSIONS, { papers: {}, calls: [] })).papers;
  const summaries = (await readRows<SummaryRow>(SUMMARIES)).filter((r) => r.ok && r.summary !== null && r.summarySha256 !== null && r.repeat <= mostRepeat);
  for (const grader of GRADERS.filter((g) => graderIds === null || graderIds.includes(g.id))) {
    for (let attempt = 1; attempt <= MOST_ATTEMPTS; attempt += 1) {
      const grades = (await readRows<GradeRow>(GRADES)).filter((g) => g.grader === grader.id);
      const todoOf = (paper: Paper): { hash: string; summary: string; control: boolean }[] => {
        const found = new Map<string, { hash: string; summary: string; control: boolean }>();
        for (const row of summaries.filter((r) => r.paper === paper.id)) found.set(row.summarySha256 ?? "", { hash: row.summarySha256 ?? "", summary: row.summary ?? "", control: false });
        for (const c of CONTROLS.filter((c) => c.paper === paper.id)) found.set(sha256(c.summary), { hash: sha256(c.summary), summary: c.summary, control: true });
        // In the order of the summaries' own hashes, which says nothing of the arm.
        return [...found.values()].sort((a, b) => a.hash.localeCompare(b.hash)).filter((item) => {
          const mine = grades.filter((g) => g.paper === paper.id && g.summarySha256 === item.hash);
          return !mine.some((g) => g.ok) && mine.length < MOST_ATTEMPTS;
        });
      };
      const total = papers.reduce((sum, paper) => sum + todoOf(paper).length, 0);
      if (total === 0) break;
      console.log(`grade ${grader.id}, pass ${attempt}: ${total} to mark`);
      await pool(papers, 3, async (paper) => {
        const lists = conclusions[paper.id] ?? {};
        const all = GRADERS.flatMap((g) => lists[g.id] ?? []);
        if (GRADERS.some((g) => !lists[g.id])) { console.log(`  ${paper.id}: a conclusions list is missing; not graded`); return; }
        const gradeOne = async (item: { hash: string; summary: string; control: boolean }): Promise<void> => {
          if (!money.left()) return;
          const reply = await call(grader, { system: GRADER_SYSTEM, paper: texts.get(paper.id) ?? "", ask: gradeAsk(all, item.summary), schema: GRADE_SCHEMA, holdPaper: true });
          money.add(reply.usd);
          let parsed: { unsupported?: GradeRow["unsupported"]; conclusions?: { id: string; conveyed: boolean }[] } = {};
          try { parsed = JSON.parse(reply.text) as typeof parsed; } catch { /* a failed row below */ }
          const conveyed = Object.fromEntries((parsed.conclusions ?? []).map((c) => [c.id, c.conveyed]));
          const whole = reply.ok && Array.isArray(parsed.unsupported) && all.every((c) => typeof conveyed[c.id] === "boolean");
          const row: GradeRow = {
            runId, at: new Date().toISOString(), grader: grader.id, paper: paper.id, summarySha256: item.hash, control: item.control, ...counted(reply),
            ok: whole, reason: whole ? null : reply.reason ?? "the answer was not the form asked", unsupported: whole ? parsed.unsupported ?? [] : [], conveyed: whole ? conveyed : {}
          };
          await appendFile(GRADES, `${JSON.stringify(row)}\n`);
          if (!whole) console.log(`  ${grader.id} ${paper.id} ${item.hash.slice(0, 8)}: FAILED ${row.reason}`);
        };
        const [first, ...rest] = todoOf(paper);
        // The first call writes the held copy of the paper; the rest read it.
        if (first) await gradeOne(first);
        await pool(rest, 3, gradeOne);
      });
      if (!money.left()) { console.log(`stopped at the cap: US$${money.total().toFixed(2)}`); break; }
    }
  }
  console.log(`grade: US$${money.total().toFixed(2)} spent in all`);
};

// ---------------------------------------------------------------------------------------------------------------

const main = async (): Promise<void> => {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      texts: { type: "string" }, listings: { type: "string" }, famous: { type: "string" }, scratch: { type: "string" },
      arms: { type: "string" }, graders: { type: "string" }, cap: { type: "string" }, width: { type: "string" }, repeats: { type: "string" }
    }
  });
  const step = positionals[0];
  const cap = values.cap !== undefined ? Number(values.cap) : CAP_USD;
  if (!(cap > 0 && cap <= CAP_USD)) throw new Error(`--cap must be over 0 and at most ${CAP_USD}`);
  const list = (given: string | undefined): string[] | null => (given ? given.split(",").map((s) => s.trim()).filter(Boolean) : null);
  const need = (name: "texts" | "listings" | "famous" | "scratch"): string => {
    const value = values[name];
    if (!value) throw new Error(`--${name} is needed`);
    return value;
  };
  if (step === "papers") return papersStep(need("listings"), need("famous"), need("texts"));
  if (step === "key") {
    const state = await openRouterKeyState();
    console.log(`OpenRouter key: limit ${state.limit ?? "none set"}, left ${state.remaining ?? "not given"}, used ${state.usage ?? "not given"} (US$)`);
    return;
  }
  if (step === "smoke") return smokeStep();
  if (step === "spent") { console.log(`US$${(await spentSoFar()).toFixed(2)}`); return; }
  const papers = await loadPapers();
  const texts = await loadTexts(need("texts"), papers);
  if (step === "conclusions") return conclusionsStep(texts, papers, need("scratch"), cap);
  if (step === "summarize") return summarizeStep(texts, papers, list(values.arms), cap, values.width !== undefined ? Number(values.width) : 6);
  if (step === "check") return checkStep(texts, papers, cap);
  if (step === "grade") return gradeStep(texts, papers, list(values.graders), cap, values.repeats !== undefined ? Number(values.repeats) : REPEATS);
  throw new Error("step: papers, key, smoke, spent, conclusions, summarize, check or grade");
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : "failed");
    process.exitCode = 1;
  });
}
