# The bar, fixed before any scored run

The scoring rules were fixed on 28 November 2026, before the first scored run, and committed with the fixtures. Later additions are marked with their dates. [Fixtures](fixtures.json)

## What each arm is

| Arm | What it does | Where its bytes come from |
|---|---|---|
| **Cloudflare** | Workers AI Markdown conversion over REST (`POST /accounts/{id}/ai/tomarkdown`), no model | The same bytes the local arm converts, fetched once per item per repeat |
| **Local** | `markit` (`@shiftlabs/markit` 0.8.0, pinned in `package.json`) for HTML; `pdftotext` for a PDF, and `tesseract` over each page when the PDF has no text layer | The shared fetch |
| **Source** | The source's own route: arXiv's export API (title, authors, abstract) and its HTML version of the paper; GitHub's README API and repository API; Substack's post API; docsify's Markdown file; X's oEmbed. Any HTML it gets is converted with `markit`, so this arm differs from the local arm only in the route | Its own requests |
| **Kit baseline** | The kit's own `htmlToText`, what `read_text` stores today. Outside the bar: it only tells whether any arm beats what the kit already does | The shared fetch |

Every request is polite in the kit's way: its pauses per host (fifteen seconds for arXiv), a time limit, no cookie, credential or referrer, and a client name that says what is asking. The Cloudflare request carries the Cloudflare token, and only to Cloudflare. No arm uses a signed-in browser: text depth is a public read.

## Scoring one row

One row per item, per arm, per repeat, losses included.

- **Normalisation, the same for every arm.** HTML tags and Markdown link targets (`](...)`) are removed, entities decoded, then Unicode NFKC, lower case, and every character that is not a letter or a digit dropped. This makes line breaks, line-end hyphens, ligatures, curly quotes, table pipes and `<br>` count for nothing, and leaves the words and their order.
- **Passage intact:** the normalised passage is inside the normalised output.
- **Title right:** the normalised expected title is inside the normalised output.
- **Author right:** the normalised expected author is inside the normalised output. An item whose source names no author (`author: null`) is not scored for author.
- **Size:** bytes (UTF-8) and characters of the output, and tokens **estimated** as characters ÷ 4 for every arm. No tokenizer is run.
- **A read that fails** keeps its row, with a reason: an HTTP answer (`answered-403`), `timed-out`, `unreachable`, `not-a-page`, `no-route` (the arm has no route for this source), `not-run` (the arm could not run, said why), or the block reason below.
- **`no-route` is not a loss.** It is counted apart, as not applicable.

## Across repeats

An item **passes** for an arm when its passage is intact on at least 2 of the 3 repeats. The count that passed all 3 is shown beside it.

## Winning a modality

An arm wins a modality when the number of items it passes is at least 2 more than the next arm's, and it has **no loss on author**: its count of items with the author right (on at least 2 of 3 repeats, over items that name one) is not below the next arm's.

- An arm with `no-route` on every item of a modality is not in that modality's race.
- A modality with fewer than 2 items cannot be won by this bar (the X Article, the page built by JavaScript). For those the recommendation is by what blocked each arm, and says so.
- Where no arm wins, the recommendation says it is a tie and chooses on cost and reach, saying so.

## Block reasons

A read that did not get the passage is given one reason, from what was observed: **sign-in** (the answer asks to sign in or is a sign-in shell), **paywall** (the answer says the words are for subscribers), **rendering** (the answer is a page whose words are put in by JavaScript), **format** (the bytes are a kind the arm cannot read, such as a scan without OCR), **refused** (an HTTP refusal such as 403 or 429 with no sign-in or paywall said), or **converter** (the bytes held the words but the conversion lost them).

## Added later, each dated

- **28 November 2026, while building the runner, before any scored run:** a reason `absent`, for a read that holds text but not the passage when none of the reasons above fits (an abstract alone, for one); and **sign-in** is also given when the request was sent on to an address whose path or query names a sign-in or onboarding page.
- **28 November 2026, after the first scoring:** the step that removes HTML tags removed from a lone `<` to the next `>`, so a passage after "x < y" in converted mathematics looked missing. It now removes only what looks like a tag, which is what this bar said. Every row was made again; the first rows are kept (`results/rows-first-scoring.jsonl`). The scoring rule itself did not change.
- **28 November 2026, while writing up:** two reasons judged by hand and not given by the runner: **converter** for a PDF whose conversion lost the passage (the runner looks for the passage in the bytes only when they are HTML), and **incomplete source** for arXiv's HTML version holding only part of the paper.

## Size of a converted arXiv paper

Reported in bytes and characters, minimum, median and maximum, per arm, with n, against the 65,536-byte limit on `extract` that the kit observed.
