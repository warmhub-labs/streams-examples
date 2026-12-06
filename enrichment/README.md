# Text depth by modality: a spike

This trial uses the published [`@warmhub/streams-kit`](https://www.npmjs.com/package/@warmhub/streams-kit). The two search probes name their made-up records themselves (`src/probe-graph.ts`). The person's own agent acquires words through the kit. Which way of getting **text depth**, the resource's own words from a public read, works best for each modality?

Run on 28 November 2026: 21 items and one probe, four arms, three repeats, 264 rows, all kept in [`results/rows.jsonl`](results/rows.jsonl), with the tables in [`results/RESULTS.md`](results/RESULTS.md). The bar was committed before any scored run ([`BAR.md`](BAR.md)).

## What it found

**No arm won any modality by the bar.** The bar asks for 2 more items than the next arm. Cloudflare, local conversion and the sources' own routes tied on arXiv (5 of 6 each, each missing a different paper), on blog posts and on repositories. On the two PDFs local conversion led Cloudflare by one, the scan. The X Article and the page built by JavaScript have one item each, so the bar cannot decide them; they are judged by what blocked each arm. Where the bar picks no winner, the recommendation below chooses on reach, cost and size, and says so.

| Modality | Recommended for text depth | Why, from the rows |
|---|---|---|
| **arXiv paper** | The **export API** for title, authors and abstract, held in a searchable field. Then the **PDF converted locally** (`pdftotext`) for the full text, held in a WarmHub File | A three-way tie at 5 of 6. Local and Cloudflare gave text within 2% of each other's size on every paper, and they lost the same paper. On KAN, the passage crosses a page break, and both outputs put the next page's figure caption in the middle of the sentence (seen in both). arXiv's HTML version won that paper but was silently incomplete for another: the RAG survey's v1 HTML holds only its Conclusion, and nothing in the answer says so. Local is free, needs no credential and took 0.4 s a paper against Cloudflare's 1.5 s. A check that uses the HTML version only when its text is about as long as the PDF's might take both wins. It was not tried |
| **Blog post** | The kit's own **`htmlToText`**, as `read_text` does today | Cloudflare, local and the kit each got 6 of 6, and the same 5 of 6 authors. The kit's text was the smallest (median 21 KiB against 38 KiB for Cloudflare on these six), needs nothing new, and takes 2 ms. Paul Graham's essay names no author on the page, so no arm found him: an author comes from preview depth, not text |
| **GitHub repository** | The **README API** with the repository API, unauthenticated | A tie at 5 of 5 for Cloudflare, local and the source route. The source route gives the README as its author wrote it, at between an eighth and three quarters of the size of the converted page, and the owner from the repository record. The kit's baseline lost the owner on 2 of 5. GitHub documents a limit of 60 unauthenticated requests an hour from one address, and each repository takes two. This run did not come near it, but a first run over hundreds of saves would need pacing |
| **X Article** | **No public read reaches it.** Leave it to full depth: the person's agent reading in their own signed-in browser, or a paid API (decision record 0004) | Every arm, every repeat. x.com sent the request on to its sign-in page (`/i/jf/onboarding/web?…mode=login`). oEmbed answered 404 for the article's address. For the post that wraps the article, it gives only a `t.co` link. Cloudflare's conversion cannot help: it converts bytes it is given |
| **Page built by JavaScript** | Record it as blocked by **rendering** and leave it to full depth, unless the site has a route of its own | Cloudflare, local and the kit all got the page's empty shell (7 to 57 bytes of text). Only docsify's own Markdown file gave the words, and that route belongs to docsify. Cloudflare's Browser Rendering is a different product and was not tried |
| **PDF outside arXiv** | **Local**: `pdftotext`, and `tesseract` on each page when there is no text layer | Local got both PDFs and Cloudflare one, a lead of one, so the bar picks no winner. The difference is a scan: Cloudflare's conversion does no OCR and gave 991 bytes from Shannon's 45 scanned pages. OCR of the 45 pages took 44 s a read. Neither the kit's `read_text` nor its polite fetch reads a PDF at all |

**Cloudflare's conversion was never better than local conversion on any item.** It matched local on every PDF with text and every HTML page, did not read the scan, and took longer. It needs a credential, and on some pages it gave twice local's size: Lilian Weng's post was 94 KiB against 50 KiB. On this evidence the case for running it at save (decision record 0004, Revisit) is not made.

### The size of a converted arXiv paper

**Median 103 KiB** (about 105,000 characters, an estimated 26,000 tokens), from 37 KiB to 134 KiB, converted from the PDF by Cloudflare and by local alike. That is six papers: each paper's PDF was the same bytes in all three repeats, so the 18 reads per arm are six measurements, not eighteen. The source route's text, which adds the abstract to arXiv's HTML, reached 206 KiB. **5 of the 6 papers are over the 65,536 bytes `extract` holds;** only the 2017 Transformer paper (37 KiB) fits. So full text does not fit in `extract`. It needs a WarmHub File, or the text cut, as `read_text` cuts it today.

### Meaning search reaches fields, not a File's bytes

**Observed** on the throwaway graph on 28 November ([`results/search-probe.md`](results/search-probe.md)). A passage in a record's field was found by a paraphrase within seconds, first in vector and hybrid mode. The same passage held only in a File's bytes was not found by paraphrase or by its exact words, in any mode, 18 minutes after the File was written. The File was found by its name. Those records were shapeless. To show that this holds for the real shape, a paraphrase of words 1,500 characters into an existing `AcquiredRepresentation`'s `extract` on the same graph found that record first in vector and hybrid modes (read only). So full text kept in a File is kept, not searched. Anything an agent should find by meaning belongs in a field: the abstract, the opening, or a summary as `Commentary`. Not tested: a File of another media type, a longer wait, a File's own data fields, or whether words deep in a long `extract` are reached as well as words near its start.

### What blocks a text-depth read, by reason

| Reason | Where it was observed |
|---|---|
| **Sign-in** | The X Article, for every arm: x.com answers a signed-out request with its sign-in page |
| **Paywall** | Not observed. The probe, a New York Times article, was refused with 403 by every arm before any paywall could show. The Substack post was free |
| **Rendering** | The page built by JavaScript, for every arm that converts the page it is sent |
| **Format** | A scan, for Cloudflare (no OCR). Any PDF, for the kit's `read_text` (it reads only HTML) |
| **Refused** | The New York Times, 403 to every arm |
| **Converter** | KAN's passage across a page break, for `pdftotext` and for Cloudflare alike. The runner marked these rows `absent`, because it checks a PDF's own bytes for the passage only when they are HTML. They were judged by hand from the PDF's text |
| **Incomplete source** | arXiv's HTML version of the RAG survey (v1), which holds only the Conclusion |

### For the kit

- **The polite fetch cannot carry a PDF.** It hands back text decoded as a page. This spike kept the bytes by giving it a `fetch` that copies them (`src/fetch.ts`). Text depth for papers needs the kit's fetch to return bytes.
- **`read_text` already does as well as anything tried here for blog posts.** It does not do as well for a repository's owner. Given an arXiv paper's PDF, the kit's arm read nothing. `read_text` on the paper's abstract page (`/abs/`), which it would fetch for a saved arXiv locator, was not tried, and would hold at most the abstract.

### How far to trust it

- 21 items is small. A tie at 5 of 6 says the arms are close on these papers, not that they are equal.
- **"Title right" and "author right" are upper bounds.** They are substring checks after spaces and punctuation are removed, so a short name can match inside other words: "Wei" inside "we investigate", "Yao", "Liu", "Gao", "llm". They decided nothing here, because no arm won on passages.
- **The arXiv HTML finding is for version 1 only.** The fixtures pin `v1`. A save carries no version, and the latest version's HTML (the RAG survey's later versions, for one) was not tried.
- **The three probe records are still on the throwaway graph:** `rep/spike/meaning-search-probe/field-text`, `rep/spike/meaning-search-probe/field-text/twin` and the File `rep/spike/meaning-search-probe/file-text`.
- The passages were chosen from each source's own words before any arm ran. The X Article's passage comes from the author's own copy of the essay, assumed to match. It made no difference: nothing read the article.
- **The first scoring had a fault, found on ReAct and fixed before these rows.** The step that removes HTML tags took a lone `<` in converted mathematics as the start of a tag. It then removed the text up to the next `>`, which made a passage that was there look missing. The fix removes only what looks like a tag, with a regression test (`src/score.test.ts`). Every row was then made again: local, kit and Cloudflare from the same cached bytes, the source routes with fresh requests. The first scoring's rows are kept in [`results/rows-first-scoring.jsonl`](results/rows-first-scoring.jsonl). Before the fix, ReAct's source row was the only one seen to lose a passage this way. The fixed scoring also passes ReAct's local and Cloudflare rows, which the first scoring had already passed.
- Within a repeat, the local and Cloudflare arms convert the same bytes, so they are paired. Across repeats the bytes are fetched again. They differed for 7 items (the five repository pages, Paul Graham's essay and X's sign-in page, all pages that change per request), and no passage, title or author score changed between repeats for any item or arm.

## Files

| File | What it is |
|---|---|
| [`BAR.md`](BAR.md) | The arms, the scoring and the win bar, committed before any scored run |
| [`fixtures.json`](fixtures.json) | The 21 items and one probe, each passage chosen from the source itself, committed with the bar |
| [`results/rows.jsonl`](results/rows.jsonl) | One row per item, per arm, per repeat, losses included: scores, sizes, reasons and hashes. No page or converted text |
| [`results/RESULTS.md`](results/RESULTS.md) | Generated from the rows: the per-item table, each modality against the bar, the size of a converted arXiv paper, and what each failed read met |
| `src/fetch.ts` | The kit's polite fetch with the answer's bytes kept, so a PDF survives it |
| `src/arms.ts` | The arms: Cloudflare, local (`markit`, `pdftotext`, `tesseract`), the sources' own routes, and the kit's `htmlToText` as a baseline |
| `src/score.ts` | The one normalisation and scoring every arm gets |
| `src/run.ts`, `src/report.ts` | The runner and the report |
| `src/search-probe.ts` | The meaning-search probe, on the throwaway graph only |
| `src/search-depth-probe.ts`, [`results/search-depth.md`](results/search-depth.md) | How deep into one long field search reaches. Search reached a made-up passage at character 60,000 of a 64,000-character `extract` every time, but one paraphrase of three missed its passage at 1,500 and 20,000 |

## Running it

Needs `pdftotext`, `pdfinfo` and `pdftoppm` (Poppler) and `tesseract` on the path, and `markit`, which this repository's `pnpm install` brings in.

```bash
pnpm exec tsx enrichment/src/run.ts --repeats 3 --arms local,source,kit
```

The Cloudflare arm runs on the bytes the first run kept, so its rows pair with the local arm's. Its account and token are read from the environment (`CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`) or from a file named by `ENRICHMENT_CLOUDFLARE_ENV`, never printed and never written to the rows:

```bash
pnpm exec tsx enrichment/src/run.ts --repeats 3 --arms cloudflare --from-cache
```

```bash
pnpm exec tsx enrichment/src/report.ts
```

The bytes each repeat fetched stay in `enrichment/.cache/`, which git ignores. arXiv asks every crawler for fifteen seconds between requests, so three repeats take about half an hour.

`markit` here is `@shiftlabs/markit` 0.8.0, a native binary for each platform behind an npm package, Its health check covered only the registry: the version was published on 18 November 2026, and the package depends on `chalk`, `commander` and its platform binaries. The binary's source was not read. Running it through `npx` was refused by this machine's permission check, and pnpm's supply-chain policy then allowed the install. khub used a `markit`; that it is this one was not confirmed.
