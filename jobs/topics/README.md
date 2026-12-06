# Find saves by subject

“Which of these saves help me work on HTTP caching?” The topic keeper describes which adopted subjects each saved item is mainly about. In the hosted app you can browse Topics and open a topic page. On the throwaway graph, read back the job's counts through the kit.

The fixture includes HTTP core, executable HTTP cache tests, HTTP extension specifications, and JavaScript proposals. The cache tests directly fit the sample subject, while the unrelated JavaScript proposals should have no fitting topic. The broader HTTP resources give the keeper a boundary to judge.

## Run it once

Complete [the throwaway graph setup](../README.md) and install the public [topic keeper skill](https://github.com/warmhub-labs/streams-skills/tree/main/skills/streams-topic-keeper). The commands here use the published `@warmhub/streams-kit@^0.3.1` through the example's graph check.

1. Ask your agent, with you in conversation, to propose an HTTP caching topic. Give it a boundary about storage, freshness, revalidation, and behavior of shared HTTP caches. The agent proposes it through `topic_propose`. Review the proposed label and boundary and say whether you adopt it. The agent records adoption through `vocabulary_set` only on your words and uses the topic identifier returned by the proposal.
2. Ask your own agent to run the installed topic keeper skill once in interactive mode over the sample saves. Choose the scope and cap yourself. Have it read the adopted vocabulary and standing instructions through `topics_left` before writing claims. A recorded decision that no adopted topic fits is a valid answer for the unrelated save.
3. Ask for the count of claims, the count of saves for which no topic fit, and how many saved items are left for the keeper. Read the counts with the same kit configuration used for the run.

```sh
node jobs/kit.mjs health '{}'
```

For this shared exercise, keep the HTTP caching topic adopted and claim at least two genuinely relevant items before the primer and brief examples. The adopted topic alone can support primer research; the claims give those jobs saved material to use.

## Steer it

Decide how strict the topic should be. For example, you can tell the keeper to use HTTP caching only when a resource actually describes or tests cache behavior, including individual focused documents in a broader repository where the save is about one of those documents. That keeps a generic library or tool mention from joining the topic. Ask the agent to keep the words you actually give with `instruction_set` scoped to `topic-keeper`. Let it apply the instruction to unprocessed items in the scratch inbox, and ask why the broader HTTP material was included, left out, or deferred. To revise the vocabulary boundary itself, do that as your own act in the conversation.

## Schedule it

Choose a recipe for [macOS](https://github.com/warmhub-labs/streams-skills/tree/main/recipes/launchd), [cron or systemd](https://github.com/warmhub-labs/streams-skills/tree/main/recipes/cron-systemd), [Claude routines](https://github.com/warmhub-labs/streams-skills/tree/main/recipes/claude-routine), or [Orca](https://github.com/warmhub-labs/streams-skills/tree/main/recipes/orca-bot). Tell the agent the cadence and per-run cap you want and have it keep those words as a standing instruction before setup. Gate the wake on `work-check --kind topic-claim`. Wake your agent with the installed skill on exit 0 and stop on exit 10. Keep adoption and vocabulary editing in the conversation.

## Run receipt

See the [observed proposal, adoption, and claim runs](../receipts.md#topics).
