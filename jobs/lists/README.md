# Keep a short attention list

“What should I inspect while I build shared-cache tests?” An attention list holds a small selection for that question. The list keeper explains each placement, says when an item fits no open list, and removes its own placements for items you finish. You choose the charter and how many items the list can hold.

In this example, the fixture contains HTTP core, an executable cache test suite, HTTP extension specifications, and unrelated JavaScript proposals. The kit reads the same public sample saves as the other jobs.

## Run it once

Complete [the throwaway graph setup](../README.md) first and install the public [list keeper skill](https://github.com/warmhub-labs/streams-skills/tree/main/skills/streams-list-keeper). Use the scratch configuration throughout. The commands below use the published `@warmhub/streams-kit@^0.3.1` through the example's graph check.

1. Tell your own agent to open one attention list in the example graph and give it a charter and a bound. If it suits you, ask for an HTTP caching list that holds at most two specifications or test resources useful for building shared-cache tests. Use your own words for the charter. The agent carries the request through `list_set`. This is your act, so make it in the conversation.
2. Ask your agent to run the installed list keeper skill once in interactive mode. Ask it to consider the sample saves and give counts of placements and cases where no open list fits. The skill reads the charter and instructions through `lists_left`. An unrelated sample is a useful check that the list remains focused.
3. Have your agent read the result privately. Ask how many open lists there are, how many items the list holds, and how many saved items still await a placement decision.

```sh
node jobs/kit.mjs lists_left '{}'
```

The web app has no attention-list page yet. The kit readback is the surface for this example. The hosted web app also does not display the throwaway graph.

## Steer it

The charter can admit both specifications and tests. A standing instruction can say which of them deserves the first place. For instance, you could tell the agent to put executable tests before specifications when both answer the charter. Ask the agent to keep the words you actually give through `instruction_set`, scoped to `list-keeper`, and apply them on the next pass. If both types already hold a place, ask it to reconsider their order. The bound and charter still apply.

## Schedule it

Choose a [scheduler recipe](https://github.com/warmhub-labs/streams-skills/tree/main/recipes) for your host. Tell the agent the cadence and per-run item cap, and have it preserve those words as a standing instruction for the list keeper before setup. The recipe should gate on `work-check --kind placement` and wake your own agent with the installed skill only on exit 0. Exit 10 means nothing is waiting. Keep the same scratch configuration when trying the recipe by hand.

## Run receipt

See the [observed bounded list run and readback](../receipts.md#lists).
