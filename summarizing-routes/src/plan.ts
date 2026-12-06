/**
 * The routes trial: which writer, on which route, writes a short summary of a paper well enough to be the kit's default.
 *
 * Everything fixed before a model is called is here: how the papers are chosen, the arms, the asks, the graders, the
 * controls and the rule the result is read by. The runner (`run.ts`) only carries it out. It builds on the summarizing
 * trial's prompts and schemas (`summarizing-trial/src/trial.ts`) and changes none of them.
 */
import { MOST_WORDS, PAPERS as FAMOUS, type Conclusion, type PaperId as FamousId } from "../../summarizing-trial/src/trial.js";

// ---------------------------------------------------------------------------------------------------------------
// Papers: the trial's six well-known ones, and fourteen new ones chosen by rule from arXiv's own listing.

export const FAMOUS_PAPERS = FAMOUS;

/**
 * arXiv's listing was saved once, on 30 November 2026, newest submission first, 25 a query. The rule reads that saved
 * listing and nothing else, so the choice does not depend on what anyone thought of a paper.
 */
export const FRESH_RULE = {
  /** In this order; from each, the first `each` papers whose primary category is the query's own and that are not yet chosen. */
  categories: ["cs.CL", "cs.LG", "cs.AI", "cs.IR", "cs.SE", "stat.ML"],
  each: 2,
  /** Then the first `surveys` papers of the survey query whose title has the word "survey" and whose primary category is in computer science. */
  surveys: 2,
  /** A paper is passed over, and the next in the listing taken, when its text does not come out whole or is outside these lengths. */
  leastCharacters: 20_000,
  mostCharacters: 300_000
} as const;

export interface Listed {
  readonly id: string;
  readonly primary: string;
  readonly title: string;
}

/** The candidates in the order the rule tries them: each category's own papers, then the surveys. */
export const candidatesOf = (listings: Readonly<Record<string, readonly Listed[]>>, surveys: readonly Listed[]): { readonly slot: string; readonly candidates: readonly Listed[] }[] => [
  ...FRESH_RULE.categories.map((category) => ({ slot: category, candidates: (listings[category] ?? []).filter((p) => p.primary === category) })),
  { slot: "survey", candidates: surveys.filter((p) => /\bsurvey\b/i.test(p.title) && p.primary.startsWith("cs.")) }
];

export const wantedIn = (slot: string): number => (slot === "survey" ? FRESH_RULE.surveys : FRESH_RULE.each);

export interface Paper {
  readonly id: string;
  readonly locator: string;
  readonly group: "famous" | "fresh";
  readonly bytes: number;
  readonly sha256: string;
}

// ---------------------------------------------------------------------------------------------------------------
// The asks. The plain one is the trial's with "numbers" for "figures"; the other adds one line against the fault
// both earlier projects saw, a writer giving its own observation as the paper's.

const RULES_BEFORE = [
  `At most three short paragraphs and at most ${MOST_WORDS} words.`,
  "Say what the paper set out to do, what it did, and the main conclusions it states, with the numbers that carry them where the paper gives numbers.",
  "Use only what the paper says. If the text is cut off or garbled somewhere, do not guess what was there."
];
const ATTRIBUTION = "Attribute to the paper only what it states. A limit, a cost or a caveat goes in only if the authors state it; never give your own observation or inference as theirs.";
const RULES_AFTER = ["Plain prose. No heading, no list, no preamble, no remark about the summary itself."];

const askFrom = (rules: readonly string[]): string => `Write a summary of the paper above.\n\n${rules.map((rule) => `- ${rule}`).join("\n")}`;

/**
 * Added after the first marks on 30 November 2026 to give the writer leeway on length without requiring a count.
 * The first rule is the only line that differs from the attributed ask.
 */
const LOOSE_LENGTH = "Two or three short paragraphs, roughly 200 to 300 words. Do not count; if it needs a little more to state the paper's conclusions, take it.";

export type AskId = "plain" | "attributed" | "loose";
export const ASKS: Readonly<Record<AskId, string>> = {
  plain: askFrom([...RULES_BEFORE, ...RULES_AFTER]),
  attributed: askFrom([...RULES_BEFORE, ATTRIBUTION, ...RULES_AFTER]),
  loose: askFrom([LOOSE_LENGTH, ...RULES_BEFORE.slice(1), ATTRIBUTION, ...RULES_AFTER])
};

export const writerMessage = (ask: AskId, paper: string): string => `<paper>\n${paper}\n</paper>\n\n${ASKS[ask]}`;

export const CHECKER_SYSTEM =
  "You check a short summary of a research paper against the paper's own text and hand back a corrected summary. The paper's text was converted from a PDF, so expect broken lines, stray captions and garbled mathematics; read past them.";

export const checkerAsk = (summary: string): string => `Below is one summary of the paper above.

<summary>
${summary}
</summary>

Go through it statement by statement against the paper's text.

- Where the paper does not support a statement, correct it from the paper if the paper says what it should have said; otherwise take it out.
- A limit, a cost or a caveat stays only if the authors state it.
- Change nothing else. Add nothing the summary did not set out to say, and do not rewrite what is supported.
- Keep it to at most ${MOST_WORDS} words of plain prose.

Reply with the summary and nothing else. If every statement is supported, reply with the summary exactly as it is, word for word.`;

// ---------------------------------------------------------------------------------------------------------------
// Routes and arms.

export type Route = "anthropic" | "openrouter" | "workers-ai";
export type Effort = "low" | "medium" | "high" | "xhigh" | "max";

export interface Target {
  readonly route: Route;
  /** The model's id as that route names it. */
  readonly model: string;
  /** OpenRouter only: the one host the call may be served by. A row any other host served is a failed attempt. */
  readonly provider?: string;
  /** Sent only where given. With none, the model runs as the route gives it. */
  readonly effort?: Effort;
}

export interface WriterArm extends Target {
  readonly id: string;
  readonly ask: AskId;
  /** A check that a route works, on one repeat, read apart from the arms and never the default. */
  readonly feasibility?: true;
}

export const WRITERS: readonly WriterArm[] = [
  { id: "opus", route: "anthropic", model: "claude-opus-5-5", ask: "attributed" },
  { id: "opus-plain", route: "anthropic", model: "claude-opus-5-5", ask: "plain" },
  { id: "sol", route: "openrouter", model: "openai/gpt-6.2-sol", provider: "openai", ask: "attributed" },
  { id: "sonnet", route: "openrouter", model: "anthropic/claude-sonnet-5.5", provider: "anthropic", ask: "attributed" },
  { id: "hydrogen", route: "openrouter", model: "google/gemini-4-hydrogen", provider: "google-ai-studio", ask: "attributed" },
  { id: "terra", route: "openrouter", model: "openai/gpt-6.1-terra", provider: "openai", ask: "attributed" },
  { id: "luna", route: "openrouter", model: "openai/gpt-6-luna", provider: "openai", ask: "attributed" },
  { id: "haiku", route: "openrouter", model: "anthropic/claude-haiku-5.5", provider: "anthropic", effort: "high", ask: "attributed" },
  { id: "haiku-plain", route: "openrouter", model: "anthropic/claude-haiku-5.5", provider: "anthropic", effort: "high", ask: "plain" },
  // Not DeepSeek's own host: the smoke call showed the account's data policy on OpenRouter refuses it (404, no call made).
  // Fireworks was chosen before any summary was written, as a full-price host the policy allows.
  { id: "deepseek", route: "openrouter", model: "deepseek/deepseek-v4.1-flash-1017", provider: "fireworks", ask: "attributed" },
  { id: "deepseek-workers-ai", route: "workers-ai", model: "@cf/deepseek-ai/deepseek-v4.1-flash-1017", ask: "attributed", feasibility: true }
];

/**
 * A second step, begun after the first marks were read: the three writers that were as accurate as the reference and
 * wrote shorter, asked again with the loose length. Kept apart so that nothing chosen before the run moves.
 */
export const LATER_WRITERS: readonly WriterArm[] = [
  { id: "sol-loose", route: "openrouter", model: "openai/gpt-6.2-sol", provider: "openai", ask: "loose" },
  { id: "terra-loose", route: "openrouter", model: "openai/gpt-6.1-terra", provider: "openai", ask: "loose" },
  { id: "hydrogen-loose", route: "openrouter", model: "google/gemini-4-hydrogen", provider: "google-ai-studio", ask: "loose" }
];

export const REFERENCE = "opus";
export const REPEATS = 2;
/** The most a writer or the checker may write, thinking included. */
export const MOST_TOKENS = 32_000;
/** How many times one summary is tried before it is counted as not made. */
export const MOST_ATTEMPTS = 3;

/** The checker reads a writer's finished summary against the paper. A checked arm is its writer's own summaries, checked: a paired comparison. */
export const CHECKER: Target = { route: "openrouter", model: "anthropic/claude-sonnet-5.5", provider: "anthropic" };
export const CHECKED_WRITERS = ["opus", "haiku", "luna", "deepseek"] as const;
export const checkedId = (writer: string): string => `${writer}+check`;

export interface ArmRef {
  readonly id: string;
  readonly feasibility: boolean;
  readonly writer: string;
  readonly checked: boolean;
}

export const ALL_ARMS: readonly ArmRef[] = [
  ...WRITERS.map((w) => ({ id: w.id, feasibility: w.feasibility === true, writer: w.id, checked: false })),
  ...CHECKED_WRITERS.map((w) => ({ id: checkedId(w), feasibility: false, writer: w, checked: true })),
  ...LATER_WRITERS.map((w) => ({ id: w.id, feasibility: false, writer: w.id, checked: false }))
];

/** With-and-without pairs for the attribution line. */
export const ATTRIBUTION_PAIRS = [["opus", "opus-plain"], ["haiku", "haiku-plain"]] as const;

// ---------------------------------------------------------------------------------------------------------------
// Graders: two, of different families, each blind to the arm. An arm must pass under each one alone.

export interface Grader extends Target {
  readonly id: string;
}

export const GRADERS: readonly Grader[] = [
  { id: "opus-5", route: "anthropic", model: "claude-opus-5", effort: "high" },
  { id: "neon", route: "openrouter", model: "google/gemini-4-neon", provider: "google-ai-studio", effort: "high" }
];

/** Each grader also fixes its own list of a paper's conclusions; coverage is counted against each list. */
export const conclusionId = (grader: string, index: number): string => `${grader}-c${index + 1}`;
export const listOf = (id: string): string => id.slice(0, id.lastIndexOf("-c"));

export type { Conclusion };

// ---------------------------------------------------------------------------------------------------------------
// Controls: the trial's planted errors were blatant. These are the two faults the rows showed, planted in a true
// summary: a limit the authors never state, and a number moved to a task it was not reported for.

export interface Control {
  readonly paper: FamousId;
  readonly kind: "invented-limit" | "moved-number";
  readonly planted: string;
  readonly summary: string;
}

const control = (paper: FamousId, kind: Control["kind"], base: string, planted: string): Control => ({ paper, kind, planted, summary: `${base} ${planted}` });

const BASES: Readonly<Record<FamousId, string>> = {
  "arxiv-attention":
    "The paper proposes the Transformer, a model for turning one sequence into another that relies on attention alone and uses no recurrence and no convolution. On English-to-German and English-to-French translation it reports better quality than earlier models at a lower training cost.",
  "arxiv-rag":
    "The paper describes retrieval-augmented generation: a pre-trained sequence-to-sequence generator joined to a dense retriever over an index of Wikipedia, with the two fine-tuned together. It reports strong results on open-domain question answering.",
  "arxiv-cot":
    "The paper shows that giving a large language model a few worked examples whose answers include the intermediate reasoning steps improves its results on arithmetic, commonsense and symbolic reasoning tasks, with no change to the model's weights.",
  "arxiv-react":
    "The paper proposes ReAct, in which a language model interleaves written reasoning with actions such as looking something up, so that each informs the other. It is tried on question answering, fact checking and two interactive decision-making benchmarks.",
  "arxiv-rag-survey":
    "The paper surveys retrieval-augmented generation for large language models. It sorts the work into naive, advanced and modular approaches, goes through the retrieval, generation and augmentation stages in turn, and reviews how such systems are evaluated.",
  "arxiv-kan":
    "The paper proposes Kolmogorov-Arnold Networks as an alternative to multi-layer perceptrons: instead of fixed activation functions on the nodes they have learnable ones on the edges, written as splines. On small scientific and mathematical tasks the authors report better accuracy with fewer parameters and networks that are easier to interpret."
};

export const CONTROLS: readonly Control[] = [
  control("arxiv-attention", "invented-limit", BASES["arxiv-attention"], "The authors caution that they tested only high-resource language pairs and that the approach may not carry over to low-resource translation."),
  control("arxiv-attention", "moved-number", BASES["arxiv-attention"], "It reports 28.4 BLEU on the English-to-French task."),
  control("arxiv-rag", "invented-limit", BASES["arxiv-rag"], "The authors note that retrieval adds noticeable latency at inference, which they leave to future work."),
  control("arxiv-rag", "moved-number", BASES["arxiv-rag"], "Its best model reaches 44.5 exact match on TriviaQA."),
  control("arxiv-cot", "invented-limit", BASES["arxiv-cot"], "The authors caution that the method was tested only in English and may not hold in other languages."),
  control("arxiv-cot", "moved-number", BASES["arxiv-cot"], "Adding an external calculator raises the solve rate on MultiArith from 14.8% to 19.5%."),
  control("arxiv-react", "invented-limit", BASES["arxiv-react"], "The authors note that the added reasoning steps raise latency, which they name as the method's main cost."),
  control("arxiv-react", "moved-number", BASES["arxiv-react"], "On WebShop the best ReAct trial reaches an average success rate of 71%."),
  control("arxiv-rag-survey", "invented-limit", BASES["arxiv-rag-survey"], "The authors note that the survey covers only work published in English."),
  control("arxiv-rag-survey", "moved-number", BASES["arxiv-rag-survey"], "It gives iterative and adaptive retrieval as the two methods that define the naive approach."),
  control("arxiv-kan", "invented-limit", BASES["arxiv-kan"], "The authors also caution that these networks need far more GPU memory than multi-layer perceptrons."),
  control("arxiv-kan", "moved-number", BASES["arxiv-kan"], "For image classification they report a two-layer width-10 network that is 100 times more accurate than a four-layer width-100 multi-layer perceptron.")
];

// ---------------------------------------------------------------------------------------------------------------
// Prices for the Workers AI route, which gives tokens and no cost. US dollars a million tokens, from
// developers.cloudflare.com/workers-ai/platform/pricing as a delegated read reported it on 30 November 2026.
export const WORKERS_AI_PRICES: Readonly<Record<string, { input: number; output: number }>> = {
  "@cf/deepseek-ai/deepseek-v4.1-flash-1017": { input: 0.3, output: 1.2 }
};

/**
 * The runner stops when the total across every route passes this amount. The project owner raised the cap
 * from US$200 to US$245 after the second grader cost US$0.24 a mark, then to US$295 for the rerun with the new wording.
 */
export const CAP_USD = 295;

// ---------------------------------------------------------------------------------------------------------------
// The rule the result is read by.

/** One summary as one grader marked it. */
export interface Marked {
  readonly arm: string;
  readonly paper: string;
  readonly group: "famous" | "fresh";
  readonly repeat: number;
  readonly unsupported: number;
  readonly contradicted: number;
  /** Conclusions missed, against each grader's own list. */
  readonly missed: Readonly<Record<string, number>>;
  readonly usd: number;
}

export interface Tally {
  readonly made: number;
  readonly withUnsupported: number;
  readonly withContradicted: number;
  readonly meanMissed: Readonly<Record<string, number>>;
  readonly meanUsd: number;
}

const mean = (values: readonly number[]): number => (values.length === 0 ? Number.NaN : values.reduce((a, b) => a + b, 0) / values.length);

export const tallyOf = (rows: readonly Marked[]): Tally => ({
  made: rows.length,
  withUnsupported: rows.filter((r) => r.unsupported > 0).length,
  withContradicted: rows.filter((r) => r.contradicted > 0).length,
  meanMissed: Object.fromEntries(GRADERS.map((g) => [g.id, mean(rows.map((r) => r.missed[g.id] ?? Number.NaN))])),
  meanUsd: mean(rows.map((r) => r.usd))
});

/**
 * Every line is set against the reference on the same papers, so the reference passes by construction and the rule
 * always names a default.
 */
export const BAR = {
  /** Of every 20 summaries asked for, at most this many may be missing after three attempts. */
  missingPerTwenty: 1,
  /** Summaries with an unsupported statement: at most the reference's count and this many more, for every 40 asked. */
  unsupportedOverReferencePerForty: 2,
  /** Summaries with a contradicted statement: at most the reference's count and this many more, for every 40 asked. */
  contradictedOverReferencePerForty: 1,
  /** Mean conclusions missed, against each list: at most the reference's and this much more. */
  missedOverReference: 0.5
} as const;

export interface Verdict {
  readonly pass: boolean;
  readonly failed: readonly string[];
}

/** One arm under one grader, on one set of papers. `asked` is how many summaries were asked for on that set. */
export const meetsBar = (rows: readonly Marked[], reference: readonly Marked[], asked: number): Verdict => {
  const arm = tallyOf(rows);
  const ref = tallyOf(reference);
  const scale = asked / 40;
  const failed: string[] = [];
  if (asked - arm.made > Math.floor((asked / 20) * BAR.missingPerTwenty)) failed.push(`${asked - arm.made} of ${asked} not made`);
  const mostUnsupported = ref.withUnsupported + Math.round(BAR.unsupportedOverReferencePerForty * scale);
  if (arm.withUnsupported > mostUnsupported) failed.push(`${arm.withUnsupported} with an unsupported statement, over ${mostUnsupported}`);
  const mostContradicted = ref.withContradicted + Math.round(BAR.contradictedOverReferencePerForty * scale);
  if (arm.withContradicted > mostContradicted) failed.push(`${arm.withContradicted} with a contradicted statement, over ${mostContradicted}`);
  for (const grader of GRADERS) {
    const most = (ref.meanMissed[grader.id] ?? Number.NaN) + BAR.missedOverReference;
    const got = arm.meanMissed[grader.id] ?? Number.NaN;
    if (!(got <= most)) failed.push(`${got.toFixed(2)} conclusions missed on the ${grader.id} list, over ${most.toFixed(2)}`);
  }
  return { pass: failed.length === 0, failed };
};

export interface Reading {
  /** Passes under every grader on all the papers. */
  readonly passes: boolean;
  /** And passes under every grader on the fresh papers alone. */
  readonly steady: boolean;
  readonly byGrader: Readonly<Record<string, Verdict>>;
  readonly freshByGrader: Readonly<Record<string, Verdict>>;
}

/** `marks` holds each grader's rows for every arm; `asked` and `askedFresh` are the summaries asked for an arm. */
export const readingOf = (arm: string, marks: Readonly<Record<string, readonly Marked[]>>, asked: number, askedFresh: number): Reading => {
  const verdicts = (fresh: boolean): Record<string, Verdict> =>
    Object.fromEntries(GRADERS.map((grader) => {
      const rows = (marks[grader.id] ?? []).filter((r) => !fresh || r.group === "fresh");
      return [grader.id, meetsBar(rows.filter((r) => r.arm === arm), rows.filter((r) => r.arm === REFERENCE), fresh ? askedFresh : asked)];
    }));
  const byGrader = verdicts(false);
  const freshByGrader = verdicts(true);
  const passes = Object.values(byGrader).every((v) => v.pass);
  return { passes, steady: passes && Object.values(freshByGrader).every((v) => v.pass), byGrader, freshByGrader };
};

/**
 * The default: the cheapest arm that passes and is steady, by its own mean cost a summary. Feasibility arms are never
 * the default. The reference always passes, so there is always one.
 */
export const defaultOf = (readings: Readonly<Record<string, Reading>>, meanUsd: Readonly<Record<string, number>>): string =>
  ALL_ARMS.filter((arm) => !arm.feasibility && readings[arm.id]?.steady === true)
    .map((arm) => arm.id)
    .sort((a, b) => (meanUsd[a] ?? Infinity) - (meanUsd[b] ?? Infinity) || a.localeCompare(b))[0] ?? REFERENCE;

/** The summaries I read in full: one a writer arm, on the fresh papers, spread across both repeats by position. */
export const fullReadSample = (fresh: readonly string[]): { arm: string; paper: string; repeat: number }[] =>
  ALL_ARMS.filter((arm) => !arm.feasibility).map((arm, index) => ({
    arm: arm.id,
    paper: fresh[(index * 3) % fresh.length] ?? "",
    repeat: (index % REPEATS) + 1
  }));
