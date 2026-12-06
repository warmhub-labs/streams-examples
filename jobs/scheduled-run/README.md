# Keep saved items current

“Can I see what I saved, and can my agent read its words?” The scheduled run acquires resource metadata, acquires text, and fills missing titles, in that order. The hosted app shows titles and pictures on cards, and text on the saved item's page when available. In the throwaway graph, read the job's run line and check what text is waiting.

## Run it once

Complete [the throwaway graph setup](../README.md). The public HTTP caching fixture uses GitHub repositories, which the published `@warmhub/streams-kit@^0.3.1` can use to exercise the README path. There is no model or installed skill in this run.

From the repository root, set a run directory dedicated to this test. It holds the lock, resume positions and `runs.jsonl`. Keep the kit configuration and its credentials where setup put them.

```sh
export STREAMS_KIT_RUN_DIR="$(mktemp -d)"
node jobs/kit.mjs work-check --kind text
node jobs/kit.mjs scheduled-run
node jobs/kit.mjs work-check --kind text
```

Compare the counts before and after the run. Exit 10 from a work check means nothing is waiting. The saved run line lists step timings, counts, and reason codes for attempted work. Use the counts that actually appeared. A resource can be unavailable, have no text route, or need a provider configured before the kit can ask for it.

## Steer it

This deterministic run has no standing instruction. Choose the public sample saves in your throwaway graph and the supported providers to enable in the example's configuration. The fixture uses GitHub READMEs. Other public pages may need Cloudflare conversion, and supported X routes may need X credentials. Provider choices change which resources can be attempted; they do not ask the kit to prioritize a subject or spend model tokens. Keep the timing choice in your scheduler.

## Schedule it

Use the [macOS acquisition recipe](https://github.com/warmhub-labs/streams-skills/tree/main/recipes/launchd) and its `com.warmhub.streams-acquisition.plist.template`. Give the example a unique job label and filename, then fill in the template's absolute throwaway config path, a separate state directory, and the directories containing Node and `npx`. Use your chosen throttle interval. The published template wakes `scheduled-run` directly. The `text` work check measures text acquisition alone, so it is not a gate for metadata or title fill.

Try the configured command by hand first. To see one wake, load the example job as directed in the recipe, then check its `runs.jsonl` for a new run line. Unload the example job after the exercise. Keep any existing acquisition jobs out of this test.

## Run receipt

See the [observed launchd wake and run counts](../receipts.md#scheduled-run).
