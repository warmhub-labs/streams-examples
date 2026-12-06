# The summarizing trial

This trial runs apart from Streams and requires no graph. Its report and recorded results are here. [Trial results](results/RESULTS.md)

On six public papers, the trial compared the quality and cost of short summaries from four thinking settings of Haiku 5.5 against Opus 5.5 in one pass. A further run measured whether extracting conclusions before writing helped Haiku at `low`. The added runs fell below the pre-set bar.

## Files

| File | What it is |
|---|---|
| `src/trial.ts` | Everything fixed before a model was called: the papers and their hashes, the arms, the prompts, the grader, the controls, the prices, the bar and the rule for the full-read sample. The extract-then-write run's two arms, their asks and how a two-part reply is taken apart are here too, kept apart from the first run's |
| `src/trial.test.ts` | Holds the bar, the prices and the mechanism check still. Calls nothing |
| `src/run.ts` | The steps: `plan`, `conclusions`, `summarize`, `grade` |
| `src/report.ts` | Builds `results/RESULTS.md` from the rows |
| `results/conclusions.json` | Each paper's main stated conclusions, fixed before any arm ran |
| `results/summaries.jsonl` | One row per attempt, failed attempts included, 105 from the first run and 36 from the second: what was sent, what came back, the tokens, seconds and price, and the summary's words |
| `results/grades.jsonl` | One row per summary graded, and one per control: the statements the grader found unsupported and which conclusions the summary conveys |
| `results/full-read.json` | The nine summaries read in full against their whole papers (the tenth of the sample does not exist). The report says what its independence from the grader's marks rests on |
| `results/full-read-extract-then-write.json` | The four summaries of the extract-then-write run read in full, committed before its grading began |
| `results/RESULTS.md` | Generated: every summary, the totals per arm, each arm against the bar |

The papers' texts are not here. They are the spike's kept files, `enrichment/.cache/r1/work/<id>/cloudflare/output.md`, which git ignores; the spike's README says how to make them again. The runner refuses a text whose hash is not the one in `src/trial.ts`.

## Running it again

It spends money: about US$25 at the prices of 29 November 2026, and about US$3 more for the extract-then-write run. The runner stops when the rows' own total passes `--cap` (US$40 unless given).

The model key is read from `ANTHROPIC_API_KEY`, or from a file named by `SUMMARIZING_TRIAL_ANTHROPIC_ENV` that holds a line `ANTHROPIC_API_KEY=…`; with neither, the SDK uses the sign-in `ant auth login` left. It is never printed and never written to a row.

Each step does only what is not yet in the rows, so to run the whole trial afresh, move `results/` aside first.

```bash
pnpm exec tsx summarizing-trial/src/run.ts plan --count --texts enrichment/.cache/r1/work
```

```bash
pnpm exec tsx summarizing-trial/src/run.ts conclusions --scratch /tmp/summarizing-trial --texts enrichment/.cache/r1/work
```

```bash
pnpm exec tsx summarizing-trial/src/run.ts summarize --texts enrichment/.cache/r1/work
```

```bash
pnpm exec tsx summarizing-trial/src/run.ts grade --texts enrichment/.cache/r1/work
```

The extract-then-write run: its two arms only, with a scratch directory for each whole reply. Then `grade` again, which marks only what is not yet marked.

```bash
pnpm exec tsx summarizing-trial/src/run.ts summarize --arms haiku-low-extract,haiku-low-extract-rules --scratch /tmp/summarizing-trial --texts enrichment/.cache/r1/work
```

```bash
pnpm exec tsx summarizing-trial/src/report.ts
```

`conclusions` keeps the passages it copied from each paper in `--scratch`, outside the repository; only the conclusions in the grader's own words are committed.
