# Importing existing saves (`streams-import`)

Bring existing bookmarks, reading-app exports, spreadsheets, or historical Slack links into Streams without building a fleet of custom importers.

In the kit-first design, **any general agent reads and filters your source** using whatever tools you already have (HTML/CSV/JSON exports or a Slack connector), settles what to keep and which tags to map with you, and writes a simple JSONL file. One reusable capture primitive handles schema validation, deterministic capture IDs, personal PAT scope verification, receipt-first idempotency, and counts-only reporting:

- **`npx -y @warmhub/streams-kit@^0.4.1 capture`** — built into `@warmhub/streams-kit` starting in `0.4.1` and documented in the interactive [`streams-import` skill](https://github.com/warmhub-labs/streams-skills).
- **[`capture.mjs`](capture.mjs)** in this folder — a self-contained Node ESM reference implementation matching that protocol (`capture.v1`), so you can inspect the exact client contract and run or adapt it directly.

## Why imports use a short-lived personal PAT (never `agent-token`)

Streams records `PersonalAttention` under the WarmHub identity of the capture token's caller. Standing `~/.config/streams-kit/agent-token` credentials belong to a service account (`streams-agent-*`), so sending captures with an agent token would credit saves to the agent instead of you. Both `streams-kit capture` and `capture.mjs` explicitly refuse service-account tokens and require a short-lived **personal** PAT scoped only to `<org>/<graph>` with `repo:read` and `repo:write`, revoked as soon as the import finishes.

## Input format (JSONL or JSON array)

Each record may be either a **single-save shorthand** or a **grouped record** (`1..20` items sharing one `externalRecordId` and `savedAt`, such as one Slack message with multiple links):

```json
{"externalRecordId":"import-cli-rfc9110","savedAt":"2026-12-07T00:00:00Z","adapter":"cli","url":"https://www.rfc-editor.org/rfc/rfc9110","title":"HTTP Semantics (RFC 9110)","note":"Core HTTP semantics specification","tags":["http","specs"],"intents":["read"]}
{"externalRecordId":"C01234567:1765065660.000200","revision":"1765065660.000200","savedAt":"2026-12-07T00:01:00Z","adapter":"slack-import","items":[{"url":"https://www.rfc-editor.org/rfc/rfc9111","title":"HTTP Caching (RFC 9111)","discoveredVia":"https://example.com/archives/C01234567/p1765065660000200"},{"url":"https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Caching","tags":["http","caching"],"discoveredVia":"https://example.com/archives/C01234567/p1765065660000200"}]}
```

See [`fixtures/sample-import.jsonl`](fixtures/sample-import.jsonl) for the full sample input. Valid `adapter` values are `ios-shortcut`, `ios-share-extension`, `android-share`, `webextension`, `mac-menubar`, `reminders-import`, `x-bookmarks-import`, `slack-import`, `paste-form`, and `cli` (default).

## Running it

1. **Dry-run (network-free, prints counts only):**

   ```bash
   node import/capture.mjs --file import/fixtures/sample-import.jsonl
   ```

   Or with the published kit (`@warmhub/streams-kit@^0.4.1`):

   ```bash
   npx -y @warmhub/streams-kit@^0.4.1 capture --file import/fixtures/sample-import.jsonl
   ```

2. **Mint a short-lived personal capture PAT (`0600`, scoped only to your graph):**

   ```bash
   umask 077
   mkdir -p ~/.config/streams-kit/tmp
   TOKEN_NAME="streams-import-$(date -u +%Y%m%d%H%M%S)"
   wh token create \
     --name "$TOKEN_NAME" \
     --description "Temporary Streams import token" \
     --scope "<org>/<graph>=repo:read,repo:write" \
     --expires 4h \
     --json | node -e 'const d=JSON.parse(require("fs").readFileSync(0,"utf8"));if(!d.token)process.exit(1);process.stdout.write(d.token)' \
     > ~/.config/streams-kit/tmp/capture-token
   ```

3. **Run a 5-record trial first, inspect the graph, then send the rest:**

   ```bash
   node import/capture.mjs \
     --file /path/outside-repo/import.jsonl \
     --send \
     --graph <org>/<graph> \
     --token-file ~/.config/streams-kit/tmp/capture-token \
     --limit 5
   ```

   Once the first 5 saves look right in Streams, run without `--limit 5`. Each `captureId` receipt is checked (`GET /v1/captures/{captureId}/receipt`) before posting, so re-running adds no duplicates (`alreadySaved`).

4. **Revoke the temporary token immediately:**

   ```bash
   wh token revoke --name "$TOKEN_NAME"
   trash ~/.config/streams-kit/tmp/capture-token # or delete this temporary file
   ```
