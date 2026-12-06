# The bar, fixed before any live API call

Written on 1 December 2026 before the trial's live X API calls. It sets the bar for deciding whether `GET /2/tweets/{id}` returns the whole text of an X Article, under which token, and at what cost.

## Question

For a public X Article, what does `GET https://api.x.com/2/tweets/{id}` return for:

1. the **wrapping post ID** (`wrapping-post`, e.g., `2021256989876109403`), and
2. the **standalone `/i/article/{id}` ID** (`standalone-article-id`, e.g., `2021095128832622592`),

under an `app-bearer` token and/or an `oauth2-user` token?

## Query parameter rule

Each lookup asks first with the **`full`** field set:

- `tweet.fields=article,article_title,note_tweet,entities,author_id,created_at,text&expansions=author_id&user.fields=name,username`

Because X's OpenAPI specification (`docs.x.com/x-api/posts/get-posts-by-id`) rebranded parameter names (`post.fields`, `note_post`) while keeping the `/2/tweets/{id}` path, if `full` returns HTTP `400`, the runner retries that target once with **`minimal`**:

- `tweet.fields=article,note_tweet,author_id,created_at,text`

Both the fallback reason and which field set answered are recorded in the row.

## Normalisation and scoring

Identical to `enrichment/src/score.ts`:

- Strip HTML-looking tags (`</?[a-zA-Z][^<>]*>`) and Markdown link targets (`](...)`), decode HTML entities, normalize Unicode with `NFKC`, lower-case, and drop every character that is not a Unicode letter or digit.
- **Passage intact:** scored strictly against the extracted body text (never against title or author), so a title or byline never fakes a body match.
- **Title right / Author right:** scored against combined title, expanded author name/handle, and extracted body text.

## Outcome taxonomy

Every probe row produces one exhaustive `ProbeOutcome` variant:

| Outcome | Meaning |
|---|---|
| `whole` | `article` (`plain_text`, `content_state`, `text`) or `note_tweet` (or `article.preview_text` when the pre-committed passage fits inside it) holds text **and** the fixture's pre-committed `passage` is intact. |
| `preview` | `article` payload was returned (e.g., `preview_text`, `title`, or keys without a body) **and** the pre-committed `passage` is absent (or `textSource` is `article.preview_text` on an unscored fixture). |
| `unscored-body` | `article` (`plain_text`, `content_state`, `text`) or `note_tweet` returned non-empty text (`> 0` chars) on a fixture with `passage: null`. Measures structure and size only; **never** counted as `whole`. |
| `post-only` | Post returned only its wrapper `text` (such as a `t.co` link) or no text, with no `article` object. |
| `api-error` | HTTP `200` with an X `errors[]` array and no `data` (expected when querying a standalone `/i/article/{id}` on `/2/tweets/{id}`). |
| `http-error` | Non-2xx HTTP status (`400`, `401`, `403`, `404`, `429`, `5xx`), refused redirect, or malformed/oversize response. |
| `unreachable` | Network failure or request timeout. |

## Privacy and safety invariants

- **Public fixtures only.** Choose publicly accessible items independently of any person's graph.
- **No stored article prose in results:** The JSONL rows and generated Markdown report record field keys, byte/character counts, SHA-256 hashes, scores, HTTP statuses, and token kinds — never raw article text.
- **No credential leakage:** Tokens are never printed, logged, serialized into rows or reports, or forwarded on redirects (`redirect: "manual"`).

## Decision rule

- **Kit implementation.** Recommend only if `whole` is observed on scored public fixtures under `app-bearer` (or `oauth2-user`) **and** the `wrapping-post` vs `standalone-article-id` resolution path (including `CaptureOccurrence.discoveredVia` when an article is saved via a post) is accounted for. At the time of the trial, the capture worker used unauthenticated X oEmbed. The proposed X credential belongs with the person's own agent under that boundary. [Published Streams Kit](https://www.npmjs.com/package/@warmhub/streams-kit)
- **Signed-in browser fallback ("full depth"):** Recommend if the API returns only `preview`, `post-only`, or blocks the read under the available pay-per-use credential.
