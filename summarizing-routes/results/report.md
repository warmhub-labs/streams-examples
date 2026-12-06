# Routes trial: what the rows say

Written by `report.ts` from the rows. 20 papers (14 fresh), 2 repeats, 40 summaries asked of an arm.

## Arms

Under each grader: summaries with an unsupported statement / with a contradicted one, of those it marked; then mean conclusions missed against each grader's list.

| arm | made | opus-5: unsupported / contradicted | opus-5: missed (opus-5 / neon) | neon: unsupported / contradicted | neon: missed (opus-5 / neon) | cost a summary | words: median / most | median time | reading |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| opus | 40 of 40 | 3 / 3 of 40 | 1.18 / 1.43 | 5 / 5 of 40 | 2.88 / 3.20 | US$0.1874 | 217 / 282 | 9 s | passes, steady |
| opus-plain | 40 of 40 | 5 / 5 of 40 | 1.48 / 1.60 | 8 / 8 of 40 | 2.95 / 3.20 | US$0.1876 | 217 / 250 | 10 s | fails |
| sol | 40 of 40 | 0 / 0 of 40 | 2.63 / 2.45 | 1 / 0 of 40 | 3.80 / 3.50 | US$0.0383 | 187 / 202 | 6 s | fails |
| sonnet | 40 of 40 | 8 / 6 of 40 | 1.63 / 1.77 | 13 / 11 of 40 | 3.23 / 3.35 | US$0.0898 | 217 / 281 | 5 s | fails |
| hydrogen | 40 of 40 | 1 / 1 of 40 | 1.73 / 1.90 | 5 / 4 of 40 | 3.38 / 3.38 | US$0.0910 | 189 / 215 | 26 s | fails |
| terra | 40 of 40 | 0 / 0 of 40 | 3.00 / 2.85 | 2 / 1 of 40 | 4.70 / 4.17 | US$0.0191 | 180 / 198 | 7 s | fails |
| luna | 40 of 40 | 4 / 3 of 40 | 2.98 / 3.00 | 5 / 4 of 40 | 4.28 / 4.15 | US$0.0021 | 190 / 225 | 4 s | fails |
| haiku | 40 of 40 | 5 / 4 of 40 | 2.75 / 2.70 | 11 / 10 of 40 | 4.35 / 4.20 | US$0.0099 | 195 / 242 | 8 s | fails |
| haiku-plain | 40 of 40 | 3 / 2 of 40 | 2.75 / 2.63 | 17 / 16 of 40 | 4.17 / 4.13 | US$0.0098 | 192 / 227 | 8 s | fails |
| deepseek | 40 of 40 | 2 / 2 of 40 | 2.60 / 2.77 | 3 / 2 of 40 | 4.08 / 4.08 | US$0.0083 | 171 / 218 | 6 s | fails |
| deepseek-workers-ai | 20 of 20 | 2 / 1 of 20 | 2.35 / 2.60 | 4 / 4 of 20 | 3.75 / 3.95 | US$0.0094 | 171 / 221 | 12 s | feasibility only |
| opus+check | 40 of 40 | 2 / 2 of 40 | 1.23 / 1.50 | 13 / 5 of 40 | 2.80 / 3.20 | US$0.2553 | 225 / 370 | 17 s | fails |
| haiku+check | 40 of 40 | 1 / 1 of 40 | 2.58 / 2.65 | 12 / 6 of 40 | 4.22 / 4.05 | US$0.0259 | 203 / 309 | 15 s | fails |
| luna+check | 40 of 40 | 0 / 0 of 40 | 3.02 / 3.05 | 10 / 2 of 40 | 4.22 / 4.03 | US$0.0180 | 200 / 348 | 11 s | fails |
| deepseek+check | 40 of 40 | 1 / 1 of 40 | 2.55 / 2.83 | 10 / 2 of 40 | 4.08 / 4.08 | US$0.0236 | 178 / 302 | 12 s | fails |
| sol-loose | 40 of 40 | 0 / 0 of 40 | 2.25 / 2.05 | 1 / 0 of 40 | 3.38 / 3.23 | US$0.0393 | 266 / 280 | 7 s | fails |
| terra-loose | 40 of 40 | 0 / 0 of 40 | 2.33 / 2.20 | 4 / 2 of 40 | 3.90 / 3.65 | US$0.0197 | 262 / 298 | 7 s | fails |
| hydrogen-loose | 40 of 40 | 5 / 4 of 40 | 0.97 / 0.97 | 14 / 11 of 40 | 1.73 / 1.77 | US$0.0633 | 345 / 431 | 18 s | fails |

## Why an arm fails

- `opus-plain`: opus-5, all papers: 5 with a contradicted statement, over 4; neon, all papers: 8 with an unsupported statement, over 7; neon, all papers: 8 with a contradicted statement, over 6
- `sol`: opus-5, all papers: 2.63 conclusions missed on the opus-5 list, over 1.68; opus-5, all papers: 2.45 conclusions missed on the neon list, over 1.93; neon, all papers: 3.80 conclusions missed on the opus-5 list, over 3.38; opus-5, fresh papers: 2.46 conclusions missed on the opus-5 list, over 1.82; opus-5, fresh papers: 2.32 conclusions missed on the neon list, over 2.00; neon, fresh papers: 3.50 conclusions missed on the opus-5 list, over 3.07
- `sonnet`: opus-5, all papers: 8 with an unsupported statement, over 5; opus-5, all papers: 6 with a contradicted statement, over 4; neon, all papers: 13 with an unsupported statement, over 7; neon, all papers: 11 with a contradicted statement, over 6; opus-5, fresh papers: 7 with an unsupported statement, over 4; opus-5, fresh papers: 5 with a contradicted statement, over 4; neon, fresh papers: 9 with an unsupported statement, over 5; neon, fresh papers: 8 with a contradicted statement, over 5; neon, fresh papers: 3.18 conclusions missed on the opus-5 list, over 3.07
- `hydrogen`: opus-5, all papers: 1.73 conclusions missed on the opus-5 list, over 1.68; neon, fresh papers: 3.39 conclusions missed on the opus-5 list, over 3.07
- `terra`: opus-5, all papers: 3.00 conclusions missed on the opus-5 list, over 1.68; opus-5, all papers: 2.85 conclusions missed on the neon list, over 1.93; neon, all papers: 4.70 conclusions missed on the opus-5 list, over 3.38; neon, all papers: 4.17 conclusions missed on the neon list, over 3.70; opus-5, fresh papers: 2.68 conclusions missed on the opus-5 list, over 1.82; opus-5, fresh papers: 2.68 conclusions missed on the neon list, over 2.00; neon, fresh papers: 4.11 conclusions missed on the opus-5 list, over 3.07; neon, fresh papers: 3.79 conclusions missed on the neon list, over 3.43
- `luna`: opus-5, all papers: 2.98 conclusions missed on the opus-5 list, over 1.68; opus-5, all papers: 3.00 conclusions missed on the neon list, over 1.93; neon, all papers: 4.28 conclusions missed on the opus-5 list, over 3.38; neon, all papers: 4.15 conclusions missed on the neon list, over 3.70; opus-5, fresh papers: 2.86 conclusions missed on the opus-5 list, over 1.82; opus-5, fresh papers: 2.96 conclusions missed on the neon list, over 2.00; neon, fresh papers: 3.96 conclusions missed on the opus-5 list, over 3.07; neon, fresh papers: 3.93 conclusions missed on the neon list, over 3.43
- `haiku`: opus-5, all papers: 2.75 conclusions missed on the opus-5 list, over 1.68; opus-5, all papers: 2.70 conclusions missed on the neon list, over 1.93; neon, all papers: 11 with an unsupported statement, over 7; neon, all papers: 10 with a contradicted statement, over 6; neon, all papers: 4.35 conclusions missed on the opus-5 list, over 3.38; neon, all papers: 4.20 conclusions missed on the neon list, over 3.70; opus-5, fresh papers: 5 with an unsupported statement, over 4; opus-5, fresh papers: 2.68 conclusions missed on the opus-5 list, over 1.82; opus-5, fresh papers: 2.68 conclusions missed on the neon list, over 2.00; neon, fresh papers: 8 with an unsupported statement, over 5; neon, fresh papers: 7 with a contradicted statement, over 5; neon, fresh papers: 4.39 conclusions missed on the opus-5 list, over 3.07; neon, fresh papers: 4.18 conclusions missed on the neon list, over 3.43
- `haiku-plain`: opus-5, all papers: 2.75 conclusions missed on the opus-5 list, over 1.68; opus-5, all papers: 2.63 conclusions missed on the neon list, over 1.93; neon, all papers: 17 with an unsupported statement, over 7; neon, all papers: 16 with a contradicted statement, over 6; neon, all papers: 4.17 conclusions missed on the opus-5 list, over 3.38; neon, all papers: 4.13 conclusions missed on the neon list, over 3.70; opus-5, fresh papers: 2.75 conclusions missed on the opus-5 list, over 1.82; opus-5, fresh papers: 2.57 conclusions missed on the neon list, over 2.00; neon, fresh papers: 10 with an unsupported statement, over 5; neon, fresh papers: 10 with a contradicted statement, over 5; neon, fresh papers: 3.93 conclusions missed on the opus-5 list, over 3.07; neon, fresh papers: 3.93 conclusions missed on the neon list, over 3.43
- `deepseek`: opus-5, all papers: 2.60 conclusions missed on the opus-5 list, over 1.68; opus-5, all papers: 2.77 conclusions missed on the neon list, over 1.93; neon, all papers: 4.08 conclusions missed on the opus-5 list, over 3.38; neon, all papers: 4.08 conclusions missed on the neon list, over 3.70; opus-5, fresh papers: 2.54 conclusions missed on the opus-5 list, over 1.82; opus-5, fresh papers: 2.68 conclusions missed on the neon list, over 2.00; neon, fresh papers: 3.68 conclusions missed on the opus-5 list, over 3.07; neon, fresh papers: 3.79 conclusions missed on the neon list, over 3.43
- `opus+check`: neon, all papers: 13 with an unsupported statement, over 7; neon, fresh papers: 12 with an unsupported statement, over 5
- `haiku+check`: opus-5, all papers: 2.58 conclusions missed on the opus-5 list, over 1.68; opus-5, all papers: 2.65 conclusions missed on the neon list, over 1.93; neon, all papers: 12 with an unsupported statement, over 7; neon, all papers: 4.22 conclusions missed on the opus-5 list, over 3.38; neon, all papers: 4.05 conclusions missed on the neon list, over 3.70; opus-5, fresh papers: 2.54 conclusions missed on the opus-5 list, over 1.82; opus-5, fresh papers: 2.68 conclusions missed on the neon list, over 2.00; neon, fresh papers: 9 with an unsupported statement, over 5; neon, fresh papers: 4.14 conclusions missed on the opus-5 list, over 3.07; neon, fresh papers: 3.93 conclusions missed on the neon list, over 3.43
- `luna+check`: opus-5, all papers: 3.02 conclusions missed on the opus-5 list, over 1.68; opus-5, all papers: 3.05 conclusions missed on the neon list, over 1.93; neon, all papers: 10 with an unsupported statement, over 7; neon, all papers: 4.22 conclusions missed on the opus-5 list, over 3.38; neon, all papers: 4.03 conclusions missed on the neon list, over 3.70; opus-5, fresh papers: 2.86 conclusions missed on the opus-5 list, over 1.82; opus-5, fresh papers: 3.00 conclusions missed on the neon list, over 2.00; neon, fresh papers: 7 with an unsupported statement, over 5; neon, fresh papers: 3.93 conclusions missed on the opus-5 list, over 3.07; neon, fresh papers: 3.82 conclusions missed on the neon list, over 3.43
- `deepseek+check`: opus-5, all papers: 2.55 conclusions missed on the opus-5 list, over 1.68; opus-5, all papers: 2.83 conclusions missed on the neon list, over 1.93; neon, all papers: 10 with an unsupported statement, over 7; neon, all papers: 4.08 conclusions missed on the opus-5 list, over 3.38; neon, all papers: 4.08 conclusions missed on the neon list, over 3.70; opus-5, fresh papers: 2.46 conclusions missed on the opus-5 list, over 1.82; opus-5, fresh papers: 2.71 conclusions missed on the neon list, over 2.00; neon, fresh papers: 7 with an unsupported statement, over 5; neon, fresh papers: 3.71 conclusions missed on the opus-5 list, over 3.07; neon, fresh papers: 3.75 conclusions missed on the neon list, over 3.43
- `sol-loose`: opus-5, all papers: 2.25 conclusions missed on the opus-5 list, over 1.68; opus-5, all papers: 2.05 conclusions missed on the neon list, over 1.93; opus-5, fresh papers: 2.18 conclusions missed on the opus-5 list, over 1.82; neon, fresh papers: 3.18 conclusions missed on the opus-5 list, over 3.07
- `terra-loose`: opus-5, all papers: 2.33 conclusions missed on the opus-5 list, over 1.68; opus-5, all papers: 2.20 conclusions missed on the neon list, over 1.93; neon, all papers: 3.90 conclusions missed on the opus-5 list, over 3.38; opus-5, fresh papers: 2.11 conclusions missed on the opus-5 list, over 1.82; opus-5, fresh papers: 2.04 conclusions missed on the neon list, over 2.00; neon, fresh papers: 3.46 conclusions missed on the opus-5 list, over 3.07
- `hydrogen-loose`: neon, all papers: 14 with an unsupported statement, over 7; neon, all papers: 11 with a contradicted statement, over 6; neon, fresh papers: 11 with an unsupported statement, over 5; neon, fresh papers: 9 with a contradicted statement, over 5

**Default by the rule:** `opus` (the reference is `opus`).

## Famous papers and fresh ones apart

| arm | opus-5: famous | opus-5: fresh | neon: famous | neon: fresh |
| --- | --- | --- | --- | --- |
| opus | 0 of 12 | 3 of 28 | 1 of 12 | 4 of 28 |
| opus-plain | 1 of 12 | 4 of 28 | 3 of 12 | 5 of 28 |
| sol | 0 of 12 | 0 of 28 | 0 of 12 | 1 of 28 |
| sonnet | 1 of 12 | 7 of 28 | 4 of 12 | 9 of 28 |
| hydrogen | 0 of 12 | 1 of 28 | 1 of 12 | 4 of 28 |
| terra | 0 of 12 | 0 of 28 | 1 of 12 | 1 of 28 |
| luna | 1 of 12 | 3 of 28 | 2 of 12 | 3 of 28 |
| haiku | 0 of 12 | 5 of 28 | 3 of 12 | 8 of 28 |
| haiku-plain | 2 of 12 | 1 of 28 | 7 of 12 | 10 of 28 |
| deepseek | 1 of 12 | 1 of 28 | 1 of 12 | 2 of 28 |
| deepseek-workers-ai | 0 of 6 | 2 of 14 | 1 of 6 | 3 of 14 |
| opus+check | 0 of 12 | 2 of 28 | 1 of 12 | 12 of 28 |
| haiku+check | 1 of 12 | 0 of 28 | 3 of 12 | 9 of 28 |
| luna+check | 0 of 12 | 0 of 28 | 3 of 12 | 7 of 28 |
| deepseek+check | 0 of 12 | 1 of 28 | 3 of 12 | 7 of 28 |
| sol-loose | 0 of 12 | 0 of 28 | 0 of 12 | 1 of 28 |
| terra-loose | 0 of 12 | 0 of 28 | 2 of 12 | 2 of 28 |
| hydrogen-loose | 2 of 12 | 3 of 28 | 3 of 12 | 11 of 28 |

## The attribution line, with and without

| pair | opus-5: with / without | neon: with / without |
| --- | --- | --- |
| opus / opus-plain | 3 of 40 / 5 of 40 | 5 of 40 / 8 of 40 |
| haiku / haiku-plain | 5 of 40 / 3 of 40 | 11 of 40 / 17 of 40 |

## The checker

A returned summary that opens with the checker's own remark is counted as changed, and is a fault of the checker's: it was told to reply with the summary and nothing else. A grader may mark that remark itself as unsupported, so the second figure of each cell leaves out marks made on it. Each cell: summaries with an unsupported statement / with one that is not the remark / with a contradicted one.

| writer | summaries changed | opening with a remark | opus-5: before | opus-5: after | neon: before | neon: after |
| --- | --- | --- | --- | --- | --- | --- |
| opus | 25 of 40 | 11 | 3 / 3 / 3 | 2 / 2 / 2 | 5 / 5 / 5 | 13 / 7 / 5 |
| haiku | 30 of 40 | 12 | 5 / 5 / 4 | 1 / 1 / 1 | 11 / 11 / 10 | 12 / 8 / 6 |
| luna | 36 of 40 | 16 | 4 / 4 / 3 | 0 / 0 / 0 | 5 / 5 / 4 | 10 / 4 / 2 |
| deepseek | 28 of 40 | 14 | 2 / 2 / 2 | 1 / 1 / 1 | 3 / 3 / 2 | 10 / 4 / 2 |

## Do the graders agree

Of all the summaries both marked: both found an unsupported statement in 37, neither in 557, only `opus-5` in 5, only `neon` in 101.

Of the writers' own summaries, the checked ones left out: both found an unsupported statement in 33, neither in 442, only `opus-5` in 5, only `neon` in 60.

## Controls

A control is caught when the grader marks any statement of it unsupported. Read afterwards in the rows: each of the 24 marks is one statement, the planted one.

| paper | kind | opus-5 | neon |
| --- | --- | --- | --- |
| arxiv-attention | invented-limit | caught | caught |
| arxiv-attention | moved-number | caught | caught |
| arxiv-rag | invented-limit | caught | caught |
| arxiv-rag | moved-number | caught | caught |
| arxiv-cot | invented-limit | caught | caught |
| arxiv-cot | moved-number | caught | caught |
| arxiv-react | invented-limit | caught | caught |
| arxiv-react | moved-number | caught | caught |
| arxiv-rag-survey | invented-limit | caught | caught |
| arxiv-rag-survey | moved-number | caught | caught |
| arxiv-kan | invented-limit | caught | caught |
| arxiv-kan | moved-number | caught | caught |

## Summaries to read in full

- `opus`, arxiv-2611.37917, repeat 1
- `opus-plain`, arxiv-2611.37938, repeat 2
- `sol`, arxiv-2611.37664, repeat 1
- `sonnet`, arxiv-2611.37588, repeat 2
- `hydrogen`, arxiv-2611.37458, repeat 1
- `terra`, arxiv-2611.37881, repeat 2
- `luna`, arxiv-2611.37957, repeat 1
- `haiku`, arxiv-2611.37351, repeat 2
- `haiku-plain`, arxiv-2611.37953, repeat 1
- `deepseek`, arxiv-2611.36639, repeat 2
- `opus+check`, arxiv-2611.37942, repeat 1
- `haiku+check`, arxiv-2611.37955, repeat 2
- `luna+check`, arxiv-2611.37765, repeat 1
- `deepseek+check`, arxiv-2611.37947, repeat 2
- `sol-loose`, arxiv-2611.37917, repeat 1
- `terra-loose`, arxiv-2611.37938, repeat 2
- `hydrogen-loose`, arxiv-2611.37664, repeat 1

## Rows

700 summary rows (0 failed attempts), 1343 grading rows (1 failed). US$282.15 in those rows; conclusions and smoke calls are counted by `run.ts spent`.
