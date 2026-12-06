# Routes trial

Which writer, on which route, writes a short summary of a paper well enough to be the kit's default. It follows the [summarizing trial](../summarizing-trial/README.md) and reuses its prompts, schemas and six papers.

It measures short summaries written after text acquisition.

It writes to no graph and reads none. Paper texts, and the passages a grader copies from them, stay outside the repository.

## What is fixed before any call

All of it is in [`src/plan.ts`](src/plan.ts): the rule the fourteen fresh papers are chosen by, the arms, the two asks, the checker, the two graders, the twelve controls, the cap and the rule the result is read by. `src/plan.test.ts` holds the rule to its word without calling a network.

| | |
|---|---|
| Papers | The first trial's six, and fourteen chosen by rule from arXiv's listing as saved on 30 November 2026. |
| Repeats | Two: 40 summaries an arm. |
| Routes | Anthropic's own (the reference arm and one grader), OpenRouter with the model maker's own host pinned (every other arm), Workers AI (one feasibility arm, one repeat). |
| Graders | Two, of different families, each blind to the arm and each with its own list of a paper's conclusions. An arm must pass under each alone. |
| Bar | Set against the reference arm on the same papers, and again on the fresh papers alone. |
| Default | The cheapest arm that passes and is steady on the fresh papers. |
| Cap | US$200 over every route, counted from the rows. |

## Credentials

Key names only; no value is printed, logged or copied.

- Anthropic route: the sign-in `ant auth login` left.
- OpenRouter: `OPENROUTER_API_KEY` in `~/.config/streams-enrichment/openrouter.env`.
- Workers AI and the paper conversion: `ACCOUNT_ID` and `API_TOKEN` in `~/.config/streams-enrichment/cloudflare.env`.

## Steps

Each step does only what the rows lack, so a stopped step can resume. Get the credential owner's approval before paid runs.

```bash
tsx summarizing-routes/src/run.ts papers --listings <dir> --famous <dir> --texts <dir>
```

```bash
tsx summarizing-routes/src/run.ts smoke
```

```bash
tsx summarizing-routes/src/run.ts conclusions --texts <dir> --scratch <dir>
```

```bash
tsx summarizing-routes/src/run.ts summarize --texts <dir>
```

```bash
tsx summarizing-routes/src/run.ts check --texts <dir>
```

```bash
tsx summarizing-routes/src/run.ts grade --texts <dir>
```

```bash
tsx summarizing-routes/src/report.ts
```

`key` shows the OpenRouter key's limit and what is left; `spent` totals every row.

## Results

Run once, on 30 November 2026: 540 summaries written and 160 of them checked (700 rows, none failed), 1,343 gradings, US$293.38 over every route. The tables are in [`results/report.md`](results/report.md), written from the rows by `report.ts`. Five writers from across the cost range are set side by side in [`results/contenders.html`](results/contenders.html), written from the same rows by `python3 summarizing-routes/src/contenders.py`.

**By the rule fixed beforehand, the default is the reference: Opus 5.5, one pass, with the attribution line.** No other arm passed under both graders. That is what the rule says. What the rows show beside it:

- **The rule left length out, and length is mixed up with coverage.** The ask said "at most 200 words". The reference wrote a median of 217 words and as many as 282; Sol and Terra wrote a median of 187 and 180 and missed more conclusions. The 200-word limit was the trial writer's own choice, not a requirement of the design.
- **Sol was the most accurate writer and costs a fifth as much.** GPT 6.2 Sol: 0 summaries in 40 with an unsupported statement under Opus 5 and 1 under Neon, at US$0.04 a summary against the reference's US$0.19 (3 and 5 in 40). It fails the rule on conclusions covered alone.
- **A looser length closed part of that gap, and how much depends on the grader.** Asked for "two or three short paragraphs, roughly 200 to 300 words", Sol wrote a median of 266 words and stayed as accurate (0 and 1 in 40).
  - Under Opus 5 it missed 2.25 conclusions a summary on Opus 5's lists against the reference's 1.18; the bar is 1.68.
  - Under Neon it missed 3.38 against the reference's 2.88, which is exactly at the bar. It meets every line on all twenty papers and misses one on the fresh papers alone, by 0.11.
  - So its failure rests mostly on the marks of the grader from the reference's own model family. That is observed; why the two graders differ here is not identified.
  - These arms were added after the first marks were read, so they are not blind to them.
- **The reference was never run with the loose length.** Opus 5.5 ran only under the 200-word ask, which it overran. Whether it covers more or gets less accurate when given the room is not known.
- **Longer is not safer.** Gemini Hydrogen under the loose ask wrote a median of 345 words, covered the most of any arm (0.97 missed under Opus 5) and got less accurate: 5 and 14 summaries in 40 with an unsupported statement, from 1 and 5.
- **The checker lowered contradicted statements, and its reply format is broken.**
  - Summaries with a contradicted statement fell or held for every writer under both graders: under Neon, Haiku 10 to 6, Luna 4 to 2, DeepSeek 2 to 2, Opus 5 to 5.
  - The checker opened 11 to 16 of each writer's 40 returned summaries with a remark of its own ("The paper's text supports every statement..."), though told to reply with the summary alone. Neon marked that remark as an unsupported statement; Opus 5 did not. With those marks left out, Neon's counts after checking are 7, 8, 4 and 4 in 40 against 5, 11, 5 and 3 before.
  - A checker would need a structured reply before it could be used. Whether it is worth its cost was not settled: it adds about US$0.015 to US$0.07 a summary.
- **The attribution line helped under one grader and not clearly under the other.** Neon: Opus 5 of 40 with the line and 8 without, Haiku 11 and 17. Opus 5: Opus 3 and 5, Haiku 5 and 3.
- **The graders disagree, and Neon is the stricter.** Both marked the planted statement, and only it, in all twelve controls. On the 540 summaries the writers wrote, both found an unsupported statement in 33 and neither in 442; Neon alone found one in 60 (46 of them marked contradicted) and Opus 5 alone in 5. Which grader is right on those 65 was not checked, so every count of unsupported statements here is one grader's reading. One was read: Neon marked "averaging 72% local-window coverage" contradicted where the paper says the method reaches the target coverage in 72% of local windows. That is a real, small misstatement that Opus 5 let pass.
- **Routes.** Every model answered on its route and was served by the host pinned. DeepSeek's own host on OpenRouter is refused by the account's data policy; that arm ran on Fireworks. Workers AI served DeepSeek at about the same cost and twice the time (12 s against 6 s, median).

### The decision taken from it

**GPT 6.1 Terra is the default writer chosen for the example.** The project owner chose it for cost after reading the rows on 30 November 2026. The pre-set rule identified Opus 5.5 as the winner.

| | |
|---|---|
| Model | `openai/gpt-6.1-terra` through OpenRouter, OpenAI's own host pinned, no fallback |
| Effort | None sent; the model runs as its route gives it |
| Ask | The attributed ask with the loose length: "Two or three short paragraphs, roughly 200 to 300 words. Do not count; if it needs a little more to state the paper's conclusions, take it." (`ASKS.loose` in `src/plan.ts`) |
| Cost and time here | US$0.020 a summary, a median of 7 seconds |

What the rows say about that choice, Terra against Opus 5.5 on the same 20 papers and repeats:

- **Coverage is lower and the gap holds.** Opus 5.5 conveyed more conclusions on 15 of 20 papers under Opus 5's marks and 13 of 20 under Neon's. The mean gap is 14 and 11 points; on the 14 fresh papers it is 10 points under both. Resampling the papers puts it between 8 and 20 points and between 4 and 18.
- **Accuracy cannot be told apart.** Terra had 0 and 4 summaries in 40 with an unsupported statement, Opus 5.5 had 3 and 5. Each writer's flagged summaries fall on two to four of the 20 papers.
- **It is not length.** Terra wrote a median of 262 words against 217.

The writer is still a setting, stamped on each summary, so a later change rewrites nothing by hand.

**Where the example writer runs.** The person's own agent calls OpenRouter from their own machine, the route measured in the trial. The kit holds no model key, and the whole text sits in a cache on the agent's machine. [Published Streams Kit](https://www.npmjs.com/package/@warmhub/streams-kit)

A Cloudflare AI Gateway was considered for a possible Worker-based summarizer. The trial did not exercise that route with Terra. The project owner kept the measured local route for the example.

### Changes to the protocol during the run

Each change was recorded before the calls it covers.

- DeepSeek pinned to Fireworks, after the smoke call.
- The project owner raised the cap from US$200 to US$245, then to US$295. The second grader cost US$0.24 per mark, above the original estimate of US$0.10.
- Three arms with a loose length added after the first marks.
- The full read was not done as written. Of the fourteen summaries sampled beforehand, every number was looked for in the paper's text and found. That cannot see a number moved to the wrong thing, which is the fault the controls plant; the one case read closely is given above. The three later arms' samples were not read.
