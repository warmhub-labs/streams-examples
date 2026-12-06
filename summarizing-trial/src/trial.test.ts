import { describe, expect, it } from "vitest";
import {
  ALL_ARMS, ARMS, BAR, CONTROLS, PAPERS, REFERENCE_ARM, SUMMARY_ASK, TWO_STEP_ARMS, TWO_STEP_ASKS, TWO_STEP_BASELINE, TWO_STEP_PRIMARY, asLabelled, askOf, fullReadSample,
  meetsBar, messageOf, priceOf, quoteOffset, sha256, steady, summaryMessage, twoParts, twoStepReading, twoStepSample, wordsIn, type Arm, type Graded
} from "./trial.js";

const armOf = (id: string): Arm => {
  const arm = ARMS.find((a) => a.id === id);
  if (!arm) throw new Error(id);
  return arm;
};

/** Eighteen summaries for an arm, all clean unless a row is overridden. */
const rowsOf = (arm: string, change: (row: Graded, index: number) => Partial<Graded> = () => ({})): Graded[] =>
  PAPERS.flatMap((paper, p) =>
    [1, 2, 3].map((repeat, r) => {
      const row: Graded = { arm, paper: paper.id, repeat, unsupported: 0, contradicted: 0, missed: 1, conclusions: 5, words: 150, thinkingTokens: 400, usd: 0.01 };
      return { ...row, ...change(row, p * 3 + r) };
    })
  );

describe("the trial's fixed parts", () => {
  it("has the arms the protocol names, with one reference", () => {
    expect(ARMS.map((a) => a.id)).toEqual(["haiku-none", "haiku-low", "haiku-medium", "haiku-max", "opus-default"]);
    expect(armOf(REFERENCE_ARM)).toEqual({ id: "opus-default", model: "claude-opus-5-5", expectThinking: "either" });
    expect(BAR.summaries).toBe(18);
  });

  it("has one control a paper", () => {
    expect(CONTROLS.map((c) => c.paper)).toEqual(PAPERS.map((p) => p.id));
    for (const control of CONTROLS) expect(control.summary).toContain(control.planted);
  });

  it("picks ten summaries to read in full, two an arm and every paper", () => {
    const sample = fullReadSample();
    expect(sample).toHaveLength(10);
    expect(new Set(sample.map((s) => s.paper)).size).toBe(PAPERS.length);
    for (const arm of ARMS) expect(sample.filter((s) => s.arm === arm.id)).toHaveLength(2);
  });
});

describe("the extract-then-write run's fixed parts", () => {
  it("adds two arms and leaves the first run's alone", () => {
    expect(TWO_STEP_ARMS.map((a) => a.id)).toEqual(["haiku-low-extract", TWO_STEP_PRIMARY]);
    expect(ALL_ARMS).toHaveLength(7);
    const baseline = armOf(TWO_STEP_BASELINE);
    for (const arm of TWO_STEP_ARMS) expect({ ...arm, id: baseline.id, ask: undefined }).toEqual({ ...baseline, ask: undefined });
    for (const arm of ARMS) expect(messageOf(arm, "words")).toBe(summaryMessage("words"));
  });

  it("holds the asks still", () => {
    expect(sha256(SUMMARY_ASK)).toBe("2c80b8e77e7aae469fcefb8f783303da90ebd8d5092ddd6ea5ff753e8a5b270d");
    expect(sha256(TWO_STEP_ASKS.extract)).toBe("126346d9cd1ba9eb668f9d48f7cc899ffc76c897b821310ffbc0f8734d2f53d3");
    expect(sha256(TWO_STEP_ASKS["extract-rules"])).toBe("819aa0ad7f62099ba2ec71cc7c33bd73b478057206ffdef013fc0353e2fd1999");
  });

  it("changes only the opening in the ask without the rules", () => {
    const [opening, rules] = TWO_STEP_ASKS.extract.split("\n\nThe summary:\n\n");
    expect(opening).toContain("<findings>");
    expect(SUMMARY_ASK.endsWith(rules ?? "missing")).toBe(true);
  });

  it("names no paper, method or dataset in an ask", () => {
    const told = /transformer|attention|bleu|retriev|rag\b|chain|react|hotpot|fever|alfworld|kolmogorov|kan\b|spline|wikipedia|gpt|palm|bart/i;
    for (const arm of TWO_STEP_ARMS) expect(askOf(arm)).not.toMatch(told);
  });

  it("takes a two-part reply apart and refuses any other form", () => {
    expect(twoParts(" <findings>\nA, task, measure, 1.5\n</findings>\n\n<summary>\nIt found 1.5.\n</summary>\n")).toEqual({ findings: "A, task, measure, 1.5", summary: "It found 1.5." });
    expect(twoParts("It found 1.5.")).toBeNull();
    expect(twoParts("<findings>a</findings>")).toBeNull();
    expect(twoParts("<findings></findings><summary>s</summary>")).toBeNull();
    expect(twoParts("<findings>a</findings><summary> </summary>")).toBeNull();
    expect(twoParts("<summary>s</summary><findings>a</findings>")).toBeNull();
    expect(twoParts("Here it is. <findings>a</findings><summary>s</summary>")).toBeNull();
    expect(twoParts("<findings>a</findings><summary>s</summary> I hope this helps.")).toBeNull();
    expect(twoParts("<findings>a</findings><summary>s</summary><summary>t</summary>")).toBeNull();
  });

  it("picks four more summaries to read in full, two an arm", () => {
    expect(twoStepSample()).toEqual([
      { arm: "haiku-low-extract", paper: "arxiv-kan", repeat: 1 }, { arm: "haiku-low-extract", paper: "arxiv-attention", repeat: 1 },
      { arm: TWO_STEP_PRIMARY, paper: "arxiv-attention", repeat: 1 }, { arm: TWO_STEP_PRIMARY, paper: "arxiv-rag", repeat: 1 }
    ]);
  });

  it("reads the extract-then-write run by the lines the first run's arm failed", () => {
    const baseline = rowsOf(TWO_STEP_BASELINE, () => ({ missed: 2 }));
    expect(twoStepReading(rowsOf(TWO_STEP_PRIMARY, (_, i) => (i < 2 ? { unsupported: 1 } : {})), baseline)).toEqual({ accuracy: true, coverageKept: true });
    expect(twoStepReading(rowsOf(TWO_STEP_PRIMARY, (_, i) => (i < 3 ? { unsupported: 1 } : {})), baseline).accuracy).toBe(false);
    expect(twoStepReading(rowsOf(TWO_STEP_PRIMARY, (_, i) => (i === 0 ? { unsupported: 1, contradicted: 1 } : {})), baseline).accuracy).toBe(false);
    expect(twoStepReading(rowsOf(TWO_STEP_PRIMARY).slice(1), baseline).accuracy).toBe(false);
    expect(twoStepReading(rowsOf(TWO_STEP_PRIMARY, () => ({ missed: 3 })), baseline).coverageKept).toBe(false);
  });
});

describe("what a row is checked and priced by", () => {
  it("prices Haiku by the prompt's length and thinking as output", () => {
    expect(priceOf("claude-haiku-5-5", { inputTokens: 40_000, outputTokens: 2_000 })).toEqual({ usd: 0.005, rateCard: "standard" });
    expect(priceOf("claude-haiku-5-5", { inputTokens: 100_001, outputTokens: 2_000 }).rateCard).toBe("long-prompt");
    expect(priceOf("claude-opus-5-5", { inputTokens: 40_000, outputTokens: 2_000 }).usd).toBeCloseTo(0.2);
    expect(priceOf("claude-opus-5", { inputTokens: 100, outputTokens: 1_000, cacheReadTokens: 40_000 }).usd).toBeCloseTo(0.0455);
  });

  it("says when an arm did not run as labelled", () => {
    expect(asLabelled(armOf("haiku-none"), 0)).toBe(true);
    expect(asLabelled(armOf("haiku-none"), 300)).toBe(false);
    expect(asLabelled(armOf("haiku-max"), 0)).toBe(false);
    expect(asLabelled(armOf("haiku-max"), null)).toBe(false);
    expect(asLabelled(armOf("haiku-low"), 0)).toBe(true);
  });

  it("finds a passage across broken lines and counts words", () => {
    expect(quoteOffset("we find that\n  attention   alone\nis enough", "attention alone is enough")).toBeGreaterThan(0);
    expect(quoteOffset("attention alone", "recurrence")).toBe(-1);
    expect(wordsIn("  one two\nthree ")).toBe(3);
  });
});

describe("the bar", () => {
  const reference = rowsOf(REFERENCE_ARM);

  it("passes an arm as clean as the reference", () => {
    expect(meetsBar(armOf("haiku-low"), rowsOf("haiku-low"), reference)).toEqual({ pass: true, failed: [] });
  });

  it("fails on one contradicted statement", () => {
    const rows = rowsOf("haiku-low", (_, i) => (i === 4 ? { unsupported: 1, contradicted: 1 } : {}));
    expect(meetsBar(armOf("haiku-low"), rows, reference).pass).toBe(false);
  });

  it("allows one more summary with an unsupported statement than the reference, not two", () => {
    expect(meetsBar(armOf("haiku-low"), rowsOf("haiku-low", (_, i) => (i === 0 ? { unsupported: 1 } : {})), reference).pass).toBe(true);
    expect(meetsBar(armOf("haiku-low"), rowsOf("haiku-low", (_, i) => (i < 2 ? { unsupported: 1 } : {})), reference).pass).toBe(false);
  });

  it("fails an arm that misses half a conclusion more a summary", () => {
    const rows = rowsOf("haiku-low", (_, i) => (i % 3 === 0 ? { missed: 3 } : {}));
    expect(meetsBar(armOf("haiku-low"), rows, reference).failed.join(" ")).toContain("mean missed");
  });

  it("fails an arm behind the reference on two papers", () => {
    const rows = rowsOf("haiku-low", (row) => (row.paper === "arxiv-kan" || row.paper === "arxiv-cot" ? { missed: 3 } : {}));
    expect(meetsBar(armOf("haiku-low"), rows, reference).failed.join(" ")).toContain("behind the reference");
  });

  it("fails an arm with a summary missing or thinking where none was asked", () => {
    expect(meetsBar(armOf("haiku-low"), rowsOf("haiku-low").slice(1), reference).pass).toBe(false);
    expect(meetsBar(armOf("haiku-none"), rowsOf("haiku-none"), reference).failed.join(" ")).toContain("did not run as labelled");
  });

  it("calls an arm unsteady when dropping one repeat changes the answer", () => {
    expect(steady(armOf("haiku-low"), rowsOf("haiku-low"), reference)).toBe(true);
    const lopsided = rowsOf("haiku-low", (row) => (row.repeat === 1 ? { unsupported: 1 } : {}));
    expect(steady(armOf("haiku-low"), lopsided, reference)).toBe(false);
  });
});
