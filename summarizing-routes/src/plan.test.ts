import { describe, expect, it } from "vitest";
import { MOST_WORDS, sha256, wordsIn } from "../../summarizing-trial/src/trial.js";
import {
  ALL_ARMS, ASKS, ATTRIBUTION_PAIRS, BAR, CHECKED_WRITERS, CONTROLS, FAMOUS_PAPERS, GRADERS, REFERENCE, WRITERS, candidatesOf, checkedId, conclusionId, defaultOf, fullReadSample,
  listOf, meetsBar, readingOf, wantedIn, type Marked, type Reading
} from "./plan.js";
import { marksOf, slotsOf } from "./report.js";
import type { GradeRow, SummaryRow } from "./run.js";

const marked = (arm: string, index: number, over: Partial<Marked> = {}): Marked => ({
  arm, paper: `p${index % 20}`, group: index % 20 < 6 ? "famous" : "fresh", repeat: index < 20 ? 1 : 2, unsupported: 0, contradicted: 0,
  missed: Object.fromEntries(GRADERS.map((g) => [g.id, 1])), usd: 0.01, ...over
});
const forty = (arm: string, bad: number, over: Partial<Marked> = {}): Marked[] =>
  // The faulty summaries are spread over fresh papers, from the end.
  Array.from({ length: 40 }, (_, i) => marked(arm, i, i >= 40 - bad ? { unsupported: 1, ...over } : {}));

describe("the routes trial's plan", () => {
  it("names every arm once and pairs each checked arm with a writer", () => {
    expect(new Set(ALL_ARMS.map((a) => a.id)).size).toBe(ALL_ARMS.length);
    for (const writer of CHECKED_WRITERS) expect(WRITERS.some((w) => w.id === writer)).toBe(true);
    expect(WRITERS.some((w) => w.id === REFERENCE && w.route === "anthropic")).toBe(true);
    for (const pair of ATTRIBUTION_PAIRS) {
      const [withLine, without] = pair.map((id) => WRITERS.find((w) => w.id === id));
      expect(withLine?.ask).toBe("attributed");
      expect(without?.ask).toBe("plain");
      expect({ ...withLine, id: "", ask: "" }).toEqual({ ...without, id: "", ask: "" });
    }
  });

  it("pins a host on every OpenRouter call", () => {
    for (const target of [...WRITERS, ...GRADERS]) if (target.route === "openrouter") expect(target.provider).toBeTruthy();
  });

  it("makes the two asks differ by the attribution line alone", () => {
    const plain = ASKS.plain.split("\n");
    const extra = ASKS.attributed.split("\n").filter((line) => !plain.includes(line));
    expect(extra).toHaveLength(1);
    expect(extra[0]).toContain("Attribute to the paper only what it states");
  });

  it("plants two controls on each well-known paper, each a short summary of its own", () => {
    expect(CONTROLS).toHaveLength(FAMOUS_PAPERS.length * 2);
    for (const paper of FAMOUS_PAPERS) expect(CONTROLS.filter((c) => c.paper === paper.id).map((c) => c.kind).sort()).toEqual(["invented-limit", "moved-number"]);
    expect(new Set(CONTROLS.map((c) => sha256(c.summary))).size).toBe(CONTROLS.length);
    for (const c of CONTROLS) {
      expect(c.summary.endsWith(c.planted)).toBe(true);
      expect(wordsIn(c.summary)).toBeLessThanOrEqual(MOST_WORDS);
    }
  });

  it("offers only a category's own papers, and only surveys in computer science", () => {
    const slots = candidatesOf(
      { "cs.CL": [{ id: "1", primary: "cs.CL", title: "A" }, { id: "2", primary: "cs.LG", title: "B" }] },
      [{ id: "3", primary: "cs.CV", title: "A Survey of things" }, { id: "4", primary: "physics.optics", title: "Survey" }, { id: "5", primary: "cs.AI", title: "Surveying" }]
    );
    expect(slots.find((s) => s.slot === "cs.CL")?.candidates.map((c) => c.id)).toEqual(["1"]);
    expect(slots.find((s) => s.slot === "survey")?.candidates.map((c) => c.id)).toEqual(["3"]);
    expect(wantedIn("survey")).toBe(2);
    expect(wantedIn("cs.CL")).toBe(2);
  });

  it("gives each grader's conclusions ids that say whose list they are on", () => {
    for (const g of GRADERS) expect(listOf(conclusionId(g.id, 6))).toBe(g.id);
  });
});

describe("the rule the result is read by", () => {
  it("passes the reference against itself", () => {
    expect(meetsBar(forty(REFERENCE, 3), forty(REFERENCE, 3), 40).pass).toBe(true);
  });

  it("allows the reference's count and the margin, and no more", () => {
    const reference = forty(REFERENCE, 1);
    expect(meetsBar(forty("x", 1 + BAR.unsupportedOverReferencePerForty), reference, 40).pass).toBe(true);
    expect(meetsBar(forty("x", 2 + BAR.unsupportedOverReferencePerForty), reference, 40).pass).toBe(false);
    expect(meetsBar(forty("x", 2, { contradicted: 1 }), forty(REFERENCE, 2), 40).pass).toBe(false);
  });

  it("fails an arm that leaves summaries unmade or misses more conclusions", () => {
    const reference = forty(REFERENCE, 0);
    expect(meetsBar(forty("x", 0).slice(0, 38), reference, 40).pass).toBe(true);
    expect(meetsBar(forty("x", 0).slice(0, 37), reference, 40).failed[0]).toContain("not made");
    const missing = forty("x", 0).map((m) => ({ ...m, missed: { ...m.missed, [GRADERS[0]?.id ?? ""]: 1.6 } }));
    expect(meetsBar(missing, reference, 40).pass).toBe(false);
  });

  it("wants a pass under each grader alone, and steadiness on the fresh papers", () => {
    const [first, second] = GRADERS.map((g) => g.id);
    const clean = [...forty(REFERENCE, 0), ...forty("x", 0)];
    const harsh = [...forty(REFERENCE, 0), ...forty("x", 6)];
    expect(readingOf("x", { [first ?? ""]: clean, [second ?? ""]: clean }, 40, 28).steady).toBe(true);
    expect(readingOf("x", { [first ?? ""]: clean, [second ?? ""]: harsh }, 40, 28).passes).toBe(false);
    // Three faulty summaries pass on all forty (margin 2 over the reference's 1) and fail on the 28 fresh (margin 1).
    const edge = [...forty(REFERENCE, 1), ...forty("x", 3)];
    const reading = readingOf("x", { [first ?? ""]: edge, [second ?? ""]: edge }, 40, 28);
    expect(reading.passes).toBe(true);
    expect(reading.steady).toBe(false);
  });

  it("names the cheapest steady arm, never a feasibility arm, and the reference when none is steady", () => {
    const steady: Reading = { passes: true, steady: true, byGrader: {}, freshByGrader: {} };
    const not: Reading = { ...steady, steady: false };
    expect(defaultOf({ opus: steady, luna: steady, haiku: not }, { opus: 0.2, luna: 0.01, haiku: 0.001 })).toBe("luna");
    expect(defaultOf({ opus: steady, "deepseek-workers-ai": steady }, { opus: 0.2, "deepseek-workers-ai": 0.001 })).toBe("opus");
    expect(defaultOf({}, {})).toBe(REFERENCE);
  });

  it("picks one summary an arm to read in full, on both repeats", () => {
    const sample = fullReadSample(Array.from({ length: 14 }, (_, i) => `f${i}`));
    expect(sample).toHaveLength(ALL_ARMS.filter((a) => !a.feasibility).length);
    expect(new Set(sample.map((s) => s.repeat))).toEqual(new Set([1, 2]));
  });
});

describe("reading the rows", () => {
  const row = (arm: string, ok: boolean, usd: number, summary = "s"): SummaryRow => ({
    runId: "r", at: "t", paper: "p1", arm, repeat: 1, route: "openrouter", modelSent: "m", effortSent: null, askSha256: "a", ok, reason: ok ? null : "cut", modelReturned: "m",
    providerReturned: "h", finishReason: "stop", inputTokens: 1, outputTokens: 1, reasoningTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, seconds: 2, usd, usdSource: "response",
    words: 1, summarySha256: ok ? sha256(summary) : null, summary: ok ? summary : null
  });
  const rows = [row("luna", false, 0.01), row("luna", true, 0.02), row(checkedId("luna"), true, 0.05, "checked")];

  it("counts every attempt's cost, and a checked summary's writer too", () => {
    const slots = slotsOf(rows);
    expect(slots.get("luna p1 1")?.usd).toBeCloseTo(0.03);
    expect(slots.get(`${checkedId("luna")} p1 1`)?.usd).toBeCloseTo(0.08);
  });

  it("counts a summary only where that grader marked it, and misses against each list", () => {
    const [first, second] = GRADERS.map((g) => g.id);
    const grade: GradeRow = {
      ...row("x", true, 0.07), runId: "g", at: "t", grader: first ?? "", paper: "p1", summarySha256: sha256("s"), control: false,
      unsupported: [{ claim: "c", kind: "contradicted", why: "w" }, { claim: "d", kind: "not-found", why: "w" }],
      conveyed: { [conclusionId(first ?? "", 0)]: true, [conclusionId(first ?? "", 1)]: false, [conclusionId(second ?? "", 0)]: false }
    } as GradeRow;
    const papers = [{ id: "p1", locator: "l", group: "fresh" as const, bytes: 1, sha256: "h" }];
    const marks = marksOf(first ?? "", rows, [grade], papers);
    expect(marks).toHaveLength(1);
    expect(marks[0]).toMatchObject({ arm: "luna", unsupported: 2, contradicted: 1, missed: { [first ?? ""]: 1, [second ?? ""]: 1 } });
    expect(marksOf(second ?? "", rows, [grade], papers)).toHaveLength(0);
  });
});
