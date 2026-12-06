/**
 * Reads the routes trial's rows by the rule in `plan.ts` and writes `results/report.md`. It calls no model.
 *
 *   tsx summarizing-routes/src/report.ts
 */
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { median, sha256 } from "../../summarizing-trial/src/trial.js";
import {
  ALL_ARMS, ATTRIBUTION_PAIRS, CHECKED_WRITERS, CONTROLS, GRADERS, REFERENCE, REPEATS, checkedId, defaultOf, fullReadSample, listOf, readingOf, tallyOf,
  type Marked, type Paper, type Reading
} from "./plan.js";
import { RESULTS, readJson, readRows, type GradeRow, type PapersFile, type SummaryRow } from "./run.js";

/** How a checked summary opens when the checker spoke for itself first. Found by reading the rows, after the run. */
const CHECKER_REMARK = /^(The (paper|summary)[^.]*(support|unchanged|as written|as is)|Every statement|All statements|No changes)/;

const slotKey = (row: { arm: string; paper: string; repeat: number }): string => `${row.arm} ${row.paper} ${row.repeat}`;

/** The summary each slot ended with, and what every attempt at it cost. A checked slot also carries its writer's cost. */
export const slotsOf = (rows: readonly SummaryRow[]): Map<string, { made: SummaryRow | null; usd: number; seconds: number }> => {
  const slots = new Map<string, { made: SummaryRow | null; usd: number; seconds: number }>();
  for (const row of rows) {
    const slot = slots.get(slotKey(row)) ?? { made: null, usd: 0, seconds: 0 };
    slot.usd += row.usd;
    if (row.ok && slot.made === null) { slot.made = row; slot.seconds = row.seconds; }
    slots.set(slotKey(row), slot);
  }
  for (const writer of CHECKED_WRITERS) {
    for (const [key, slot] of slots) {
      const [arm, paper, repeat] = key.split(" ");
      if (arm !== checkedId(writer)) continue;
      const written = slots.get(`${writer} ${paper} ${repeat}`);
      slot.usd += written?.usd ?? 0;
      slot.seconds += written?.seconds ?? 0;
    }
  }
  return slots;
};

/** One grader's marks: a summary counts only when that grader marked it. */
export const marksOf = (grader: string, rows: readonly SummaryRow[], grades: readonly GradeRow[], papers: readonly Paper[]): Marked[] => {
  const group = new Map(papers.map((p) => [p.id, p.group]));
  const graded = new Map(grades.filter((g) => g.grader === grader && g.ok && !g.control).map((g) => [`${g.paper} ${g.summarySha256}`, g]));
  return [...slotsOf(rows).values()].flatMap(({ made, usd }) => {
    const grade = made ? graded.get(`${made.paper} ${made.summarySha256}`) : undefined;
    if (!made || !grade) return [];
    const missed: Record<string, number> = {};
    for (const [id, conveyed] of Object.entries(grade.conveyed)) missed[listOf(id)] = (missed[listOf(id)] ?? 0) + (conveyed ? 0 : 1);
    return [{
      arm: made.arm, paper: made.paper, group: group.get(made.paper) ?? "fresh", repeat: made.repeat,
      unsupported: grade.unsupported.length, contradicted: grade.unsupported.filter((u) => u.kind === "contradicted").length, missed, usd
    }];
  });
};

const table = (head: readonly string[], rows: readonly (readonly (string | number)[])[]): string =>
  [`| ${head.join(" | ")} |`, `| ${head.map(() => "---").join(" | ")} |`, ...rows.map((row) => `| ${row.join(" | ")} |`)].join("\n");

const main = async (): Promise<void> => {
  const papers = (await readJson<PapersFile | null>(join(RESULTS, "papers.json"), null))?.papers ?? [];
  const rows = await readRows<SummaryRow>(join(RESULTS, "summaries.jsonl"));
  const grades = await readRows<GradeRow>(join(RESULTS, "grades.jsonl"));
  const fresh = papers.filter((p) => p.group === "fresh");
  const slots = slotsOf(rows);
  const marks: Record<string, Marked[]> = Object.fromEntries(GRADERS.map((g) => [g.id, marksOf(g.id, rows, grades, papers)]));
  const asked = papers.length * REPEATS;
  const askedFresh = fresh.length * REPEATS;

  const readings: Record<string, Reading> = {};
  const meanUsd: Record<string, number> = {};
  const out: string[] = ["# Routes trial: what the rows say", "", `Written by \`report.ts\` from the rows. ${papers.length} papers (${fresh.length} fresh), ${REPEATS} repeats, ${asked} summaries asked of an arm.`, ""];

  const armRows = ALL_ARMS.map((arm) => {
    const mine = [...slots.entries()].filter(([key]) => key.startsWith(`${arm.id} `)).map(([, slot]) => slot);
    const made = mine.filter((s) => s.made !== null);
    meanUsd[arm.id] = mine.length === 0 ? Number.NaN : mine.reduce((sum, s) => sum + s.usd, 0) / Math.max(made.length, 1);
    if (!arm.feasibility) readings[arm.id] = readingOf(arm.id, marks, asked, askedFresh);
    const perGrader = GRADERS.flatMap((g) => {
      const tally = tallyOf((marks[g.id] ?? []).filter((m) => m.arm === arm.id));
      return [`${tally.withUnsupported} / ${tally.withContradicted} of ${tally.made}`, GRADERS.map((list) => (tally.meanMissed[list.id] ?? Number.NaN).toFixed(2)).join(" / ")];
    });
    const reading = readings[arm.id];
    return [
      arm.id, `${made.length} of ${arm.feasibility ? papers.length : asked}`, ...perGrader, `US$${(meanUsd[arm.id] ?? Number.NaN).toFixed(4)}`,
      made.length === 0 ? "n/a" : `${median(made.map((s) => s.made?.words ?? 0))} / ${Math.max(...made.map((s) => s.made?.words ?? 0))}`,
      made.length === 0 ? "n/a" : `${median(made.map((s) => s.seconds)).toFixed(0)} s`,
      arm.feasibility ? "feasibility only" : reading?.steady ? "passes, steady" : reading?.passes ? "passes, not steady on fresh" : "fails"
    ];
  });
  out.push("## Arms", "", "Under each grader: summaries with an unsupported statement / with a contradicted one, of those it marked; then mean conclusions missed against each grader's list.", "",
    table(["arm", "made", ...GRADERS.flatMap((g) => [`${g.id}: unsupported / contradicted`, `${g.id}: missed (${GRADERS.map((l) => l.id).join(" / ")})`]), "cost a summary", "words: median / most", "median time", "reading"], armRows), "");

  out.push("## Why an arm fails", "");
  for (const [arm, reading] of Object.entries(readings)) {
    const why = [...Object.entries(reading.byGrader).flatMap(([g, v]) => v.failed.map((f) => `${g}, all papers: ${f}`)), ...Object.entries(reading.freshByGrader).flatMap(([g, v]) => v.failed.map((f) => `${g}, fresh papers: ${f}`))];
    if (why.length > 0) out.push(`- \`${arm}\`: ${why.join("; ")}`);
  }
  out.push("", `**Default by the rule:** \`${defaultOf(readings, meanUsd)}\` (the reference is \`${REFERENCE}\`).`, "");

  out.push("## Famous papers and fresh ones apart", "");
  out.push(table(["arm", ...GRADERS.flatMap((g) => [`${g.id}: famous`, `${g.id}: fresh`])], ALL_ARMS.map((arm) => [arm.id, ...GRADERS.flatMap((g) => (["famous", "fresh"] as const).map((group) => {
    const tally = tallyOf((marks[g.id] ?? []).filter((m) => m.arm === arm.id && m.group === group));
    return `${tally.withUnsupported} of ${tally.made}`;
  }))])), "");

  out.push("## The attribution line, with and without", "");
  out.push(table(["pair", ...GRADERS.map((g) => `${g.id}: with / without`)], ATTRIBUTION_PAIRS.map(([withLine, without]) => [`${withLine} / ${without}`, ...GRADERS.map((g) => {
    const of = (arm: string): string => { const t = tallyOf((marks[g.id] ?? []).filter((m) => m.arm === arm)); return `${t.withUnsupported} of ${t.made}`; };
    return `${of(withLine)} / ${of(without)}`;
  })])), "");

  out.push("## The checker", "");
  out.push("A returned summary that opens with the checker's own remark is counted as changed, and is a fault of the checker's: it was told to reply with the summary and nothing else. A grader may mark that remark itself as unsupported, so the second figure of each cell leaves out marks made on it. Each cell: summaries with an unsupported statement / with one that is not the remark / with a contradicted one.", "");
  const plain = (text: string): string => text.toLowerCase().replace(/\W+/g, " ").trim();
  const checkerCell = (grader: string, arm: string): string => {
    const mine = [...slots.entries()].filter(([key]) => key.startsWith(`${arm} `)).flatMap(([, slot]) => (slot.made ? [slot.made] : []));
    let raw = 0, besidesRemark = 0, contradicted = 0;
    for (const made of mine) {
      const grade = grades.find((g) => g.grader === grader && g.ok && !g.control && g.paper === made.paper && g.summarySha256 === made.summarySha256);
      if (!grade) continue;
      const remark = CHECKER_REMARK.test(made.summary ?? "") ? plain((made.summary ?? "").split("\n\n")[0] ?? "") : null;
      const onRemark = (claim: string): boolean => remark !== null && (remark.includes(plain(claim).slice(0, 60)) || plain(claim).includes(remark.slice(0, 60)));
      if (grade.unsupported.length > 0) raw += 1;
      if (grade.unsupported.some((u) => !onRemark(u.claim))) besidesRemark += 1;
      if (grade.unsupported.some((u) => u.kind === "contradicted")) contradicted += 1;
    }
    return `${raw} / ${besidesRemark} / ${contradicted}`;
  };
  out.push(table(["writer", "summaries changed", "opening with a remark", ...GRADERS.flatMap((g) => [`${g.id}: before`, `${g.id}: after`])], CHECKED_WRITERS.map((writer) => {
    const checked = rows.filter((r) => r.arm === checkedId(writer) && r.ok);
    return [writer, `${checked.filter((r) => r.changed).length} of ${checked.length}`, checked.filter((r) => CHECKER_REMARK.test(r.summary ?? "")).length,
      ...GRADERS.flatMap((g) => [checkerCell(g.id, writer), checkerCell(g.id, checkedId(writer))])];
  })), "");

  out.push("## Do the graders agree", "");
  const [first, second] = GRADERS;
  if (first && second) {
    const other = new Map((marks[second.id] ?? []).map((m) => [slotKey(m), m]));
    const agreement = (keep: (m: Marked) => boolean): string => {
      let both = 0, neither = 0, onlyFirst = 0, onlySecond = 0;
      for (const m of (marks[first.id] ?? []).filter(keep)) {
        const o = other.get(slotKey(m));
        if (!o) continue;
        if (m.unsupported > 0 && o.unsupported > 0) both += 1; else if (m.unsupported > 0) onlyFirst += 1; else if (o.unsupported > 0) onlySecond += 1; else neither += 1;
      }
      return `both found an unsupported statement in ${both}, neither in ${neither}, only \`${first.id}\` in ${onlyFirst}, only \`${second.id}\` in ${onlySecond}`;
    };
    out.push(`Of all the summaries both marked: ${agreement(() => true)}.`, "", `Of the writers' own summaries, the checked ones left out: ${agreement((m) => !m.arm.endsWith("+check"))}.`, "");
  }

  out.push("## Controls", "", "A control is caught when the grader marks any statement of it unsupported. Read afterwards in the rows: each of the 24 marks is one statement, the planted one.", "");
  out.push(table(["paper", "kind", ...GRADERS.map((g) => g.id)], CONTROLS.map((c) => [c.paper, c.kind, ...GRADERS.map((g) => {
    const grade = grades.find((row) => row.grader === g.id && row.ok && row.control && row.summarySha256 === sha256(c.summary));
    return grade ? (grade.unsupported.length > 0 ? "caught" : "MISSED") : "not marked";
  })])), "");

  out.push("## Summaries to read in full", "", ...fullReadSample(fresh.map((p) => p.id)).map((s) => `- \`${s.arm}\`, ${s.paper}, repeat ${s.repeat}`), "");

  const spent = [...rows, ...grades].reduce((sum, r) => sum + r.usd, 0);
  out.push("## Rows", "", `${rows.length} summary rows (${rows.filter((r) => !r.ok).length} failed attempts), ${grades.length} grading rows (${grades.filter((g) => !g.ok).length} failed). US$${spent.toFixed(2)} in those rows; conclusions and smoke calls are counted by \`run.ts spent\`.`, "");
  await writeFile(join(RESULTS, "report.md"), out.join("\n"));
  console.log(out.join("\n"));
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : "failed");
    process.exitCode = 1;
  });
}
