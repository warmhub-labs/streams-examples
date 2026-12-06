# X Article official API spike

This isolated trial checks whether the official X API can return enough article text for the Streams Kit. It requires no WarmHub graph.

## Files

| File | What it is |
|---|---|
| [`BAR.md`](BAR.md) | The fixed pre-run bar: query parameters, scoring, outcome taxonomy, privacy invariants, and decision rule |
| [`fixtures.json`](fixtures.json) | Three public X Articles with verified wrapping `postId` and standalone `articleId` pairs |
| `src/types.ts` | Branded numeric IDs, boundary parsers, and discriminated `ProbeOutcome` union |
| `src/score.ts` | Text normalisation and scoring matching `enrichment` |
| `src/x-api.ts` | Credential loader, `GET /2/tweets/{id}` client with `minimal` fallback, and pure response classifier |
| `src/report.ts` | Generates the Markdown results table and decision recommendation from `rows.jsonl` |
| `src/run.ts` | CLI runner supporting `--plan` (zero cost/network) and live probing when a credential is present |
| `src/spike.test.ts` | Unit tests covering boundary validation, credential rules, fallback, classification, and reporting |

## Documented X API pricing and terms

*Documented (read from `docs.x.com` on 2026-12-01; separate from observed live API results):*

- **Pricing (`https://docs.x.com/x-api/getting-started/pricing`):** X uses pay-per-usage credits (no monthly subscription; 3M Post reads per monthly cycle before Enterprise). **Posts: Read** is **$0.005 per resource**, and **User: Read** is **$0.010 per resource**, deduplicated within a 24-hour UTC window.
- **Endpoints (`https://docs.x.com/x-api/posts/get-posts-by-id`, `https://docs.x.com/x-api/articles/introduction`):** `GET /2/tweets/{id}` accepts `BearerToken` and `OAuth2UserToken`. `Post.article` and `Post.article_title` list no sub-fields in OpenAPI. Documented Articles endpoints are write-only (`POST /2/articles/draft`, `POST /2/articles/{article_id}/publish`).
- **Developer Policy & Agreement (`https://docs.x.com/developer-terms/policy`, `https://docs.x.com/developer-terms/agreement`):** Offline X Content must be kept synced with edits, deletions, and protected/withheld status (as soon as reasonably possible, or within 24 hours of a request). Content redistribution to third parties is restricted. Developer Agreement §A(k) prohibits fine-tuning or training a foundation or frontier model on X Content, and §G requires keeping credentials private to the caller.

## Running it

Check the planned calls and estimated cost without making network requests:

```bash
pnpm exec tsx x-article-spike/src/run.ts --plan
```

Run the live spike once an X developer credential is placed outside the repository in `~/.config/streams-enrichment/x-api.env` (`X_BEARER_TOKEN=...`, and optionally `X_USER_TOKEN=...`) or exported in the environment (or pointed to by `X_API_ENV`):

```bash
pnpm exec tsx x-article-spike/src/run.ts
```

Regenerate the report from recorded JSONL rows:

```bash
pnpm exec tsx x-article-spike/src/report.ts
```

Run the offline unit tests:

```bash
pnpm vitest run x-article-spike/src/spike.test.ts
```
