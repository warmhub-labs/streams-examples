# Summarize a saved resource

“What did this source set out to do, and is it the one I need to open?” The summarizer writes a short account from the source's whole text. In the hosted app the summary appears on the saved item's page. The throwaway graph can be checked with the kit.

## Run it once

Complete [the throwaway graph setup](../README.md) and install the public [summarizer skill](https://github.com/warmhub-labs/streams-skills/tree/main/skills/streams-summarizer). This example uses the published `@warmhub/streams-kit@^0.3.1` through the example's graph check.

1. Run the [scheduled run example](../scheduled-run/README.md) to acquire text for the shared public fixtures. The HTTP cache test suite is a useful save to summarize before deciding whether to inspect its README.
2. Ask your own agent to follow the installed summarizer skill once in interactive mode. Choose a save and tell it how many items you want summarized. The agent should get its file from `summaries_left`, read the whole file, and write the summary with `summary_write`. The selection and the summary are the agent's work in this conversation.
3. Ask the agent to report how many selected items it summarized and how much is left. Compare the summary work check before and after using the same configuration and author lane. Note any other saves still waiting.

```sh
node jobs/kit.mjs work-check --kind summary
```

On the scratch graph, your agent can also call `read_text` for the stored representation of the sample it just summarized and read back the accompanying summary. Keep the raw read inside the conversation.

## Steer it

Tell the agent what you are trying to decide. For example, you might ask that a repository summary foreground what its tests cover and which limitation the README actually states. Ask it to keep your actual words using `instruction_set` scoped to `summarizer`, then use that instruction on a sample that still needs a summary. In the focused summary, the test coverage and source-stated limits should answer your question directly. If the source states no limitation, have the agent leave that out rather than infer one.

## Schedule it

Choose a recipe for [macOS](https://github.com/warmhub-labs/streams-skills/tree/main/recipes/launchd), [cron or systemd](https://github.com/warmhub-labs/streams-skills/tree/main/recipes/cron-systemd), [Claude routines](https://github.com/warmhub-labs/streams-skills/tree/main/recipes/claude-routine), or [Orca](https://github.com/warmhub-labs/streams-skills/tree/main/recipes/orca-bot). Give the agent your cadence and per-run cap and have it keep those words as a standing instruction before setup. Gate the wake on `work-check --kind summary`, then have your own agent follow the installed skill on exit 0. Stop on exit 10. The same hold applies on the throwaway graph.

## Run receipt

See the [observed summary and steering runs](../receipts.md#summaries).
