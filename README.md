# Streams examples

See what your agent can do with the things you save in [Streams](https://streams.warmhub.io). The examples use the published [Streams Kit](https://www.npmjs.com/package/@warmhub/streams-kit) and the [public skills and scheduler recipes](https://github.com/warmhub-labs/streams-skills).

## Worked examples

[Set up the throwaway graph and seed the sample saves](jobs/README.md).

| Job | What it gives you |
|---|---|
| [Scheduled run](jobs/scheduled-run/README.md) | More readable saved items with source details, text, and useful titles. |
| [Summaries](jobs/summaries/README.md) | A short account of a saved item grounded in its text. |
| [Topics](jobs/topics/README.md) | Saved items gathered around the subjects you adopted. |
| [Lists](jobs/lists/README.md) | A bounded selection for something you want to do. Read it back with the kit while the web page is pending. |
| [Primers](jobs/primers/README.md) | An explanation of a subject that uses public research and your saved items. |
| [Briefs](jobs/briefs/README.md) | A comparison or other synthesis that answers a question across saves. Run this job on request. |
| [Importing saves](import/README.md) | Agent-driven import from bookmarks, exports, or Slack links into JSONL and receipt-first `capture.v1` delivery (`import/capture.mjs`). |

## Trials

Each trial keeps its criteria, the observations used in the comparison, and its report.

| Folder | What it asks | What it found |
|---|---|---|
| [`enrichment/`](enrichment/README.md) | Which way of getting a saved item's own words works best for each kind: pages, papers, PDFs, repositories, videos, posts | [`results/RESULTS.md`](enrichment/results/RESULTS.md) |
| [`x-article-spike/`](x-article-spike/README.md) | Whether X's official API returns the whole text of an X Article | [`results/RESULTS.md`](x-article-spike/results/RESULTS.md) |
| [`summarizing-trial/`](summarizing-trial/README.md) | Which models write a faithful summary of a paper, graded against its stated conclusions | [`results/RESULTS.md`](summarizing-trial/results/RESULTS.md) |
| [`summarizing-routes/`](summarizing-routes/README.md) | The same, for eight models over three routes (the vendor's API, OpenRouter, Workers AI), graded blind by two models | [`results/report.md`](summarizing-routes/results/report.md) |

## Running them

Needs Node 22 or later and pnpm 10.

```bash
pnpm install
```

```bash
pnpm typecheck
```

```bash
pnpm test
```

Each folder's README says how to run it and what it reads. Keep credentials in your kit's owner-only configuration, outside the repository. The two enrichment search probes write made-up records only to a throwaway graph you name (`enrichment/src/probe-graph.ts`).

## License

MIT. See [LICENSE](LICENSE).
