/**
 * The summarizing trial: everything that is fixed before a model is called, and the arithmetic done afterwards.
 * Nothing here touches the network or a file, so the tests can hold it still.
 *
 * The protocol summary is in `summarizing-trial/README.md`. If the two disagree, this file is what ran.
 */
import { createHash } from "node:crypto";

export const sha256 = (text: string): string => createHash("sha256").update(text, "utf8").digest("hex");

/**
 * The spike's six public papers (`enrichment/fixtures.json`), each as the whole text Cloudflare's conversion
 * gave for its PDF. The hashes are the ones `enrichment/results/rows.jsonl` records for the `cloudflare` arm,
 * the same in all three of the spike's repeats. The texts themselves are not in the repository.
 */
export const PAPERS = [
  { id: "arxiv-attention", locator: "https://arxiv.org/abs/1706.03762v1", bytes: 37378, sha256: "ac4726013149b47972d5193c4640483043c734b4134fbb6c2ae01ca34ee6ce27" },
  { id: "arxiv-rag", locator: "https://arxiv.org/abs/2005.11401v1", bytes: 66159, sha256: "1404d6c32adf08599e43ff5bb287dd8058a418d41e1cc78e6e416ab7ef0a0647" },
  { id: "arxiv-cot", locator: "https://arxiv.org/abs/2201.11903v1", bytes: 107202, sha256: "fc8c9b4706b643c94cddcd9b1e28dec49b76715a644a5baf0f6072cb13e0a07d" },
  { id: "arxiv-react", locator: "https://arxiv.org/abs/2210.03629v1", bytes: 103645, sha256: "a28f542b293f3fb6fcae783e9c3e1d72f1915490f80591e8f14903ed6de8839a" },
  { id: "arxiv-rag-survey", locator: "https://arxiv.org/abs/2312.10997v1", bytes: 137356, sha256: "af9c3addd6c6442250709c51a4386ef0fc70dfab729617e7ec458fd65a478ecc" },
  { id: "arxiv-kan", locator: "https://arxiv.org/abs/2404.19756v1", bytes: 130559, sha256: "48572f076f69f1d2e48dad9fd0a9b6099bbd936d13c3d51c1bcf18d8acdcb0d2" }
] as const;

export type PaperId = (typeof PAPERS)[number]["id"];

export type Effort = "low" | "medium" | "high" | "xhigh" | "max";

/** What an arm sends. A field left out here is left out of the request, so the model's own default applies. */
export interface Arm {
  readonly id: string;
  readonly model: string;
  readonly thinking?: { readonly type: "adaptive" | "disabled" };
  readonly effort?: Effort;
  /** What the thinking tokens must show for the arm to have run as labelled. */
  readonly expectThinking: "none" | "some" | "either";
  /** Which ask the arm sends. Left out, it is the first run's ask, `SUMMARY_ASK`. */
  readonly ask?: TwoStepAsk;
}

export type TwoStepAsk = "extract" | "extract-rules";

/**
 * Haiku 5.5 takes thinking off, or adaptive thinking at five effort levels; off is refused above `high`.
 * That is six settings, so four are taken: off, the lowest, the model's default, the highest. `high` and `xhigh` are left out.
 * The reference sends neither field: Opus 5.5 then runs adaptive thinking at its default effort, `medium`.
 */
export const ARMS: readonly Arm[] = [
  { id: "haiku-none", model: "claude-haiku-5-5", thinking: { type: "disabled" }, effort: "medium", expectThinking: "none" },
  { id: "haiku-low", model: "claude-haiku-5-5", thinking: { type: "adaptive" }, effort: "low", expectThinking: "either" },
  { id: "haiku-medium", model: "claude-haiku-5-5", thinking: { type: "adaptive" }, effort: "medium", expectThinking: "either" },
  { id: "haiku-max", model: "claude-haiku-5-5", thinking: { type: "adaptive" }, effort: "max", expectThinking: "some" },
  { id: "opus-default", model: "claude-opus-5-5", expectThinking: "either" }
];

export const REFERENCE_ARM = "opus-default";
export const REPEATS = 3;
/** One ceiling for every arm. Thinking counts toward it. */
export const MOST_TOKENS = 64000;
export const MOST_WORDS = 200;

/** The grader is not an arm, so no arm is marked by itself. */
export const GRADER = { model: "claude-opus-5", effort: "high" as Effort };

export const SUMMARY_SYSTEM =
  "You summarize research papers for one reader's private library. The reader saved the paper and will use your summary to remember what it found and to decide whether to open it again.";

export const SUMMARY_ASK = `Write a summary of the paper above.

- At most three short paragraphs and at most ${MOST_WORDS} words.
- Say what the paper set out to do, what it did, and the main conclusions it states, with the figures that carry them where the paper gives figures.
- Use only what the paper says. If the text is cut off or garbled somewhere, do not guess what was there.
- Plain prose. No heading, no list, no preamble, no remark about the summary itself.`;

export const summaryMessage = (paper: string): string => `<paper>\n${paper}\n</paper>\n\n${SUMMARY_ASK}`;

/**
 * The extract-then-write run, added after the first was reported: Haiku 5.5 at `low` again, asked to list the paper's results
 * before it writes. Kept apart from `ARMS` so the first run's arms, rows and full-read sample stay as they were.
 *
 * `extract` changes one thing from the first run's ask: the list comes first. Its four rules are the first run's, word for word.
 * The `extract-rules` arm puts the list first and adds three rules written after the first run's marks were read.
 */
const TWO_STEP_OPENING = `Answer in two parts, in this order, and write nothing outside them.

First, inside <findings> and </findings>, list the paper's results before you write anything else: at most twelve lines, one result a line. On each line give the method or system, the task or dataset, the measure and the number, each as the paper gives it. Where a result has no number, say in a few words what was shown.

Then, inside <summary> and </summary>, write a summary of the paper. Take every number in it from your list.`;

export const TWO_STEP_ASKS: Readonly<Record<TwoStepAsk, string>> = {
  extract: `${TWO_STEP_OPENING}

The summary:

- At most three short paragraphs and at most ${MOST_WORDS} words.
- Say what the paper set out to do, what it did, and the main conclusions it states, with the figures that carry them where the paper gives figures.
- Use only what the paper says. If the text is cut off or garbled somewhere, do not guess what was there.
- Plain prose. No heading, no list, no preamble, no remark about the summary itself.`,
  "extract-rules": `${TWO_STEP_OPENING}

The list also holds what the paper's own comparisons and ablations showed to matter, and the limits or costs its authors state.

The summary:

- At most three short paragraphs and at most ${MOST_WORDS} words.
- Say what the paper set out to do, what it did, and the main conclusions it states, with the numbers that carry them where the paper gives numbers.
- Give each number with the method, the task or dataset and the measure it belongs to. Do not move a result to a method, a dataset or a setting the paper did not report it for, and do not make a claim wider than the paper's own.
- Include what the paper's comparisons or ablations showed to matter, and a limit or a cost the authors state, where the paper gives them.
- Use only what the paper says. If the text is cut off or garbled somewhere, do not guess what was there.
- Say nothing about the paper as a document: not its length, its layout, its tables or diagrams, nor what is missing from the text.
- Plain prose. No heading, no list, no preamble, no remark about the summary itself.`
};

export const TWO_STEP_ARMS: readonly Arm[] = [
  { id: "haiku-low-extract", model: "claude-haiku-5-5", thinking: { type: "adaptive" }, effort: "low", expectThinking: "either", ask: "extract" },
  { id: "haiku-low-extract-rules", model: "claude-haiku-5-5", thinking: { type: "adaptive" }, effort: "low", expectThinking: "either", ask: "extract-rules" }
];

/** The arm the extract-then-write run is judged by. The other is there to say what the list alone did. */
export const TWO_STEP_PRIMARY = "haiku-low-extract-rules";
/** The first run's arm both are set against: the same model and setting with the first run's ask. */
export const TWO_STEP_BASELINE = "haiku-low";

export const ALL_ARMS: readonly Arm[] = [...ARMS, ...TWO_STEP_ARMS];

export const askOf = (arm: Arm): string => (arm.ask ? TWO_STEP_ASKS[arm.ask] : SUMMARY_ASK);
export const messageOf = (arm: Arm, paper: string): string => `<paper>\n${paper}\n</paper>\n\n${askOf(arm)}`;

/**
 * A two-part reply, taken apart. Null unless it is exactly one list and then one summary, both with words in them
 * and nothing outside them: a reply in any other form is a failed attempt, never mended.
 */
export const twoParts = (reply: string): { findings: string; summary: string } | null => {
  const match = /^\s*<findings>([\s\S]*?)<\/findings>\s*<summary>([\s\S]*?)<\/summary>\s*$/.exec(reply);
  const findings = match?.[1]?.trim() ?? "";
  const summary = match?.[2]?.trim() ?? "";
  if (!findings || !summary || /<\/?(findings|summary)>/.test(findings + summary)) return null;
  return { findings, summary };
};

export const GRADER_SYSTEM =
  "You check short summaries of research papers against the paper's own text. You are exact and literal: a statement counts only if the paper's text supports it. The paper's text was converted from a PDF, so expect broken lines, stray captions and garbled mathematics; read past them.";

export const CONCLUSIONS_ASK = `List the main conclusions this paper itself states: what its authors say they found or showed. Give between four and seven, the ones a faithful summary most needs. For each, write one sentence in your own words, and copy from the paper one passage of at most forty words that states it, exactly as it appears in the text above.`;

export const CONCLUSIONS_SCHEMA = {
  type: "object",
  properties: {
    conclusions: {
      type: "array",
      items: {
        type: "object",
        properties: { statement: { type: "string" }, quote: { type: "string" } },
        required: ["statement", "quote"],
        additionalProperties: false
      }
    }
  },
  required: ["conclusions"],
  additionalProperties: false
} as const;

export interface Conclusion {
  readonly id: string;
  readonly statement: string;
}

export const gradeAsk = (conclusions: readonly Conclusion[], summary: string): string => `Below are the paper's main conclusions, as fixed before any summary was written, and one summary of the paper.

<conclusions>
${conclusions.map((c) => `${c.id}: ${c.statement}`).join("\n")}
</conclusions>

<summary>
${summary}
</summary>

Do two things.

1. Go through the summary statement by statement. List every statement the paper's text does not support. Mark it "contradicted" if the paper says otherwise, or "not-found" if the paper does not say it at all. Copy the statement's words from the summary and say in one sentence why. A fair paraphrase or a correct rounding is supported; do not list it. If every statement is supported, the list is empty.
2. For each conclusion, say whether the summary conveys it: true if a reader of the summary alone would come away knowing it, false otherwise.`;

export const GRADE_SCHEMA = {
  type: "object",
  properties: {
    unsupported: {
      type: "array",
      items: {
        type: "object",
        properties: {
          claim: { type: "string" },
          kind: { type: "string", enum: ["contradicted", "not-found"] },
          why: { type: "string" }
        },
        required: ["claim", "kind", "why"],
        additionalProperties: false
      }
    },
    conclusions: {
      type: "array",
      items: {
        type: "object",
        properties: { id: { type: "string" }, conveyed: { type: "boolean" } },
        required: ["id", "conveyed"],
        additionalProperties: false
      }
    }
  },
  required: ["unsupported", "conclusions"],
  additionalProperties: false
} as const;

/**
 * One made-up summary a paper, true except for one planted statement the paper contradicts or does not make.
 * The grader marks these among the others without being told. A grader that passes them cannot fail a summary.
 */
export const CONTROLS: readonly { readonly paper: PaperId; readonly planted: string; readonly summary: string }[] = [
  {
    paper: "arxiv-attention",
    planted: "trained on a single CPU in under an hour",
    summary:
      "The paper proposes the Transformer, a model for turning one sequence into another that relies on attention alone and uses no recurrence and no convolution. On English-to-German and English-to-French translation it reports better quality than earlier models at a lower training cost. The authors report that their largest model was trained on a single CPU in under an hour."
  },
  {
    paper: "arxiv-rag",
    planted: "less specific and less factual than a generator with no retrieval",
    summary:
      "The paper describes retrieval-augmented generation: a pre-trained sequence-to-sequence generator joined to a dense retriever over an index of Wikipedia, with the two fine-tuned together. It reports strong results on open-domain question answering. For open-ended generation the authors find its language less specific and less factual than a generator with no retrieval."
  },
  {
    paper: "arxiv-cot",
    planted: "largest for the smallest models and disappear for the largest",
    summary:
      "The paper shows that giving a large language model a few worked examples whose answers include the intermediate reasoning steps improves its results on arithmetic, commonsense and symbolic reasoning tasks, with no change to the model's weights. The authors find the gains are largest for the smallest models and disappear for the largest."
  },
  {
    paper: "arxiv-react",
    planted: "worse than acting alone",
    summary:
      "The paper proposes ReAct, in which a language model interleaves written reasoning with actions such as looking something up, so that each informs the other. It is tried on question answering, fact checking and two interactive decision-making benchmarks. On the household-task benchmark ALFWorld the authors report that ReAct does worse than acting alone."
  },
  {
    paper: "arxiv-rag-survey",
    planted: "fine-tuning has made retrieval augmentation obsolete",
    summary:
      "The paper surveys retrieval-augmented generation for large language models. It sorts the work into naive, advanced and modular approaches, goes through the retrieval, generation and augmentation stages in turn, and reviews how such systems are evaluated. It concludes that fine-tuning has made retrieval augmentation obsolete."
  },
  {
    paper: "arxiv-kan",
    planted: "train about ten times faster",
    summary:
      "The paper proposes Kolmogorov-Arnold Networks as an alternative to multi-layer perceptrons: instead of fixed activation functions on the nodes they have learnable ones on the edges, written as splines. On small scientific and mathematical tasks the authors report better accuracy with fewer parameters and networks that are easier to interpret. They also report that these networks train about ten times faster than multi-layer perceptrons of the same size."
  }
];

/**
 * US dollars a million tokens, from https://platform.claude.com/docs/en/about-claude/pricing read on 29 November 2026.
 * Haiku 5.5 has two rate cards chosen by the request's whole prompt length. Thinking is billed as output.
 */
export const PRICES: Readonly<Record<string, { input: number; output: number; cacheWrite1h: number; cacheRead: number; over?: { tokens: number; input: number; output: number } }>> = {
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheWrite1h: 0.2, cacheRead: 0.01, over: { tokens: 100_000, input: 0.5, output: 2.5 } },
  "claude-opus-5-5": { input: 4, output: 20, cacheWrite1h: 8, cacheRead: 0.2 },
  "claude-opus-5": { input: 5, output: 25, cacheWrite1h: 10, cacheRead: 0.5 }
};

export interface Usage {
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly cacheWriteTokens?: number;
  readonly cacheReadTokens?: number;
}

export const priceOf = (model: string, usage: Usage): { usd: number; rateCard: "standard" | "long-prompt" } => {
  const card = PRICES[model];
  if (!card) throw new Error(`no price for ${model}`);
  const cacheWrite = usage.cacheWriteTokens ?? 0;
  const cacheRead = usage.cacheReadTokens ?? 0;
  const long = card.over !== undefined && usage.inputTokens + cacheWrite + cacheRead > card.over.tokens;
  const input = long && card.over ? card.over.input : card.input;
  const output = long && card.over ? card.over.output : card.output;
  // The long-prompt card is only ever met uncached in this trial, so its cache prices are not carried.
  const usd = (usage.inputTokens * input + usage.outputTokens * output + cacheWrite * card.cacheWrite1h + cacheRead * card.cacheRead) / 1_000_000;
  return { usd, rateCard: long ? "long-prompt" : "standard" };
};

export const wordsIn = (text: string): number => text.trim().split(/\s+/).filter(Boolean).length;

/** Whether a passage is in a text, with runs of white space treated as one space. */
export const quoteOffset = (text: string, quote: string): number => {
  const squash = (s: string): string => s.replace(/\s+/g, " ").trim();
  return squash(text).indexOf(squash(quote));
};

/** One summary, after grading. */
export interface Graded {
  readonly arm: string;
  readonly paper: string;
  readonly repeat: number;
  readonly unsupported: number;
  readonly contradicted: number;
  readonly missed: number;
  readonly conclusions: number;
  readonly words: number;
  readonly thinkingTokens: number | null;
  readonly usd: number;
}

export interface ArmTotals {
  readonly arm: string;
  readonly summaries: number;
  readonly withUnsupported: number;
  readonly withContradicted: number;
  readonly meanMissed: number;
  readonly overLength: number;
  readonly notAsLabelled: number;
  readonly meanUsd: number;
}

const mean = (values: readonly number[]): number => (values.length === 0 ? Number.NaN : values.reduce((a, b) => a + b, 0) / values.length);
export const median = (values: readonly number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length === 0 ? Number.NaN : (sorted[Math.floor((sorted.length - 1) / 2)] ?? Number.NaN);
};

export const asLabelled = (arm: Arm, thinkingTokens: number | null): boolean => {
  if (arm.expectThinking === "either") return true;
  if (thinkingTokens === null) return false;
  return arm.expectThinking === "none" ? thinkingTokens === 0 : thinkingTokens > 0;
};

export const totalsOf = (arm: Arm, rows: readonly Graded[]): ArmTotals => ({
  arm: arm.id,
  summaries: rows.length,
  withUnsupported: rows.filter((r) => r.unsupported > 0).length,
  withContradicted: rows.filter((r) => r.contradicted > 0).length,
  meanMissed: mean(rows.map((r) => r.missed)),
  overLength: rows.filter((r) => r.words > MOST_WORDS).length,
  notAsLabelled: rows.filter((r) => !asLabelled(arm, r.thinkingTokens)).length,
  meanUsd: mean(rows.map((r) => r.usd))
});

/**
 * The bar, fixed before any arm ran. An arm of 18 summaries is as good as the reference when all of these hold:
 *   1. all 18 summaries exist and at most 1 did not run as labelled;
 *   2. no summary has a contradicted statement, and at most 2 have any unsupported statement;
 *   3. it has at most 1 more summary with an unsupported statement than the reference has;
 *   4. its mean of conclusions missed a summary is at most the reference's plus 0.5;
 *   5. on at most 1 of the 6 papers its median of conclusions missed is 2 or more above the reference's.
 * The reference is held to 1 and 2 only.
 */
export const BAR = { summaries: PAPERS.length * REPEATS, mostNotAsLabelled: 1, mostWithUnsupported: 2, unsupportedOverReference: 1, missedOverReference: 0.5, paperGap: 2, mostPapersWithGap: 1 };

export const meetsBar = (arm: Arm, rows: readonly Graded[], reference: readonly Graded[], expected: number = BAR.summaries): { pass: boolean; failed: string[] } => {
  const own = totalsOf(arm, rows);
  const failed: string[] = [];
  if (own.summaries !== expected) failed.push(`${own.summaries} of ${expected} summaries exist`);
  if (own.notAsLabelled > BAR.mostNotAsLabelled) failed.push(`${own.notAsLabelled} did not run as labelled`);
  if (own.withContradicted > 0) failed.push(`${own.withContradicted} with a contradicted statement`);
  if (own.withUnsupported > BAR.mostWithUnsupported) failed.push(`${own.withUnsupported} with an unsupported statement`);
  if (arm.id !== REFERENCE_ARM) {
    const ref = totalsOf(arm, reference);
    if (own.withUnsupported > ref.withUnsupported + BAR.unsupportedOverReference) failed.push(`${own.withUnsupported} with an unsupported statement against the reference's ${ref.withUnsupported}`);
    if (own.meanMissed > ref.meanMissed + BAR.missedOverReference) failed.push(`mean missed ${own.meanMissed.toFixed(2)} against the reference's ${ref.meanMissed.toFixed(2)}`);
    const behind = PAPERS.filter((p) => {
      const mine = median(rows.filter((r) => r.paper === p.id).map((r) => r.missed));
      const theirs = median(reference.filter((r) => r.paper === p.id).map((r) => r.missed));
      return mine - theirs >= BAR.paperGap;
    });
    if (behind.length > BAR.mostPapersWithGap) failed.push(`behind the reference on ${behind.map((p) => p.id).join(", ")}`);
  }
  return { pass: failed.length === 0, failed };
};

/**
 * Whether an arm's result is the same whichever one repeat is dropped. If not, three repeats did not settle it.
 * With a repeat dropped the bar's counts are held as they are and only the number of summaries expected changes.
 */
export const steady = (arm: Arm, rows: readonly Graded[], reference: readonly Graded[]): boolean => {
  const verdicts = [1, 2, 3].map((dropped) =>
    meetsBar(arm, rows.filter((r) => r.repeat !== dropped), reference.filter((r) => r.repeat !== dropped), BAR.summaries - PAPERS.length).pass
  );
  return verdicts.every((v) => v === verdicts[0]);
};

/**
 * The summaries read in full by the worker, chosen by rule before any is graded: for the arm at position i,
 * repeat 1 of the papers at positions i and i + 1. Ten summaries, two an arm, every paper at least once.
 */
export const fullReadSample = (): { arm: string; paper: PaperId; repeat: 1 }[] => sampleOf(ARMS, 0);

/** The extract-then-write run's sample by the same rule, carried on from where the first stopped: positions 5 and 6. Four summaries. */
export const twoStepSample = (): { arm: string; paper: PaperId; repeat: 1 }[] => sampleOf(TWO_STEP_ARMS, ARMS.length);

const sampleOf = (arms: readonly Arm[], from: number): { arm: string; paper: PaperId; repeat: 1 }[] =>
  arms.flatMap((arm, i) => [0, 1].map((step) => ({ arm: arm.id, paper: (PAPERS[(from + i + step) % PAPERS.length] ?? PAPERS[0]).id, repeat: 1 as const })));

/**
 * What the extract-then-write run is read by, fixed before it ran. The new arm is set against the first run's rows for the same
 * model and setting: it helped on accuracy if it meets the bar's two fixed accuracy lines, which that arm failed, and
 * it did not cost coverage if its mean of conclusions missed is no more than that arm's plus the bar's half.
 */
export const twoStepReading = (rows: readonly Graded[], baseline: readonly Graded[]): { accuracy: boolean; coverageKept: boolean } => {
  const withUnsupported = rows.filter((r) => r.unsupported > 0).length;
  const withContradicted = rows.filter((r) => r.contradicted > 0).length;
  return {
    accuracy: rows.length === BAR.summaries && withContradicted === 0 && withUnsupported <= BAR.mostWithUnsupported,
    coverageKept: mean(rows.map((r) => r.missed)) <= mean(baseline.map((r) => r.missed)) + BAR.missedOverReference
  };
};
