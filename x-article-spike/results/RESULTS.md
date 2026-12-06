# X Article official API spike results

Generated from `rows.jsonl` (6 rows; fixtures chosen 2026-12-01).

## Observed API results

| Fixture | Target | Requested ID | Token | Field set | HTTP | Outcome | Article keys | Size | Passage |
|---|---|---|---|---|---|---|---|---|---|
| x-article-shumer | wrapping-post | `2021256989876109403` | app-bearer | full | 200 | **whole** (article.plain_text) | cover_media, entities, plain_text, preview_text, title | 27.0 KiB (27607 chars) | intact |
| x-article-shumer | standalone-article-id | `2021095128832622592` | app-bearer | full | 200 | api-error (Not Found Error) | – | – | – |
| x-article-bookwormengr | wrapping-post | `2057909493250539891` | app-bearer | full | 200 | unscored-body (article.plain_text) | cover_media, entities, media_entities, plain_text, preview_text, title | 15.4 KiB (15769 chars) | – |
| x-article-bookwormengr | standalone-article-id | `2057886253249662976` | app-bearer | full | 200 | api-error (Not Found Error) | – | – | – |
| x-article-ajgodinho | wrapping-post | `2047002598415221208` | app-bearer | full | 200 | unscored-body (article.plain_text) | cover_media, entities, plain_text, preview_text, title | 4.7 KiB (4764 chars) | – |
| x-article-ajgodinho | standalone-article-id | `2046967448843210752` | app-bearer | full | 200 | api-error (Not Found Error) | – | – | – |

**Target comparison:** `wrapping-post` (whole×1, unscored-body×2) vs `standalone-article-id` (api-error×3).

## Documented X API pricing and terms

*Read from `docs.x.com` on 2026-12-01, kept separate from observed API results:*

- **Pricing (`https://docs.x.com/x-api/getting-started/pricing`):** Pay-per-usage credits with no monthly subscription (3M Post reads per monthly billing cycle before Enterprise). **Posts: Read = $0.005 per resource**; **User: Read = $0.010 per resource**, deduplicated within a 24-hour UTC window.
- **Endpoints (`https://docs.x.com/x-api/posts/get-posts-by-id`, `https://docs.x.com/x-api/articles/introduction`):** `GET /2/tweets/{id}` lists both `BearerToken` and `OAuth2UserToken` in its security schemes. `Post.article` and `Post.article_title` list no sub-fields in the published OpenAPI schema. The documented Articles endpoints are write-only (`POST /2/articles/draft` and `POST /2/articles/{article_id}/publish`, which returns `post_id`).
- **Developer Policy & Agreement (`https://docs.x.com/developer-terms/policy`, `https://docs.x.com/developer-terms/agreement`):** Offline X Content must remain synchronized with edits, deletions, and protected or withheld status (as soon as reasonably possible, or within 24 hours of request). Redistribution to third parties is restricted (suitable for a private graph only; never leak through a Stream). Developer Agreement §A(k) prohibits fine-tuning or training a foundation or frontier model on X Content, and §G requires keeping credentials private and owned by the caller.

## Recommendation

The scored `wrapping-post` lookup returned `whole` article text. The result supports implementing X Article text acquisition in Streams Kit. [Published Streams Kit](https://www.npmjs.com/package/@warmhub/streams-kit)

- Because `standalone-article-id` did not return the article directly, the kit implementation must resolve an X Article's wrapping post via `CaptureOccurrence.discoveredVia` when an article was saved from a referring post (and leave unlinked standalone `/i/article/{id}` items for signed-in browser full-depth fallback).

- The capture worker used unauthenticated X oEmbed at the time of the trial. Adding a credential to that service would require a separate decision by the project owner.
