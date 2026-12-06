# Compare saved sources in a brief

“Can I use the HTTP specifications and the executable tests together to design a cache check?” A brief combines what several saved resources say about one question and links to the evidence it used. In this example a topic brief tells you which source to consult for the behavior, which to consult for an executable check, and what remains unanswered. A topic brief appears on the topic's page in the hosted app when you use your own capture graph. The example uses a throwaway graph, so check its result with the kit.

## Run it once

Complete [the throwaway graph setup](../README.md) and install the public [composite summarizer skill](https://github.com/warmhub-labs/streams-skills/tree/main/skills/streams-composite-summarizer). The brief uses Code Mode from the published `@warmhub/streams-kit@^0.3.1`.

1. Use the [scheduled run example](../scheduled-run/README.md) to acquire text. You can anchor the brief to the HTTP core saved item immediately. To publish it on a topic page, use the adopted HTTP caching topic once at least two relevant saves are claimed for it. Run the [topics example](../topics/README.md) for that route.
2. Ask your own agent to follow the skill once in interactive mode and make a comparison about testing a shared cache. Ask it to start with HTTP core and the executable cache tests. It should use `prepareCompositeBriefContext` to gather bounded evidence, write the brief itself, and persist it with `kit.write.writeBrief`. Have it keep links to the sources as proof of what each one contributes. The kit validates those links and pins the representations it used.
3. Have the agent read back the brief through `kit.read.briefs` and tell you whether the short read answers the comparison. Run the count check for the anchor you used from the repository root.

For a brief anchored to the saved item:

```sh
node jobs/briefs/read-briefs.mjs resource/github/httpwg/http-core
```

For a brief anchored to the adopted topic:

```sh
node jobs/briefs/read-briefs.mjs
```

## Steer it

In conversation, tell the agent what makes the comparison worth your time. For example, ask it to give one immediately testable behavior and omit background history. Ask it to keep the words you actually said as a standing instruction for `composite-summarizer` and follow them when it writes. With that focus, the brief starts with the observed behavior and the relevant check. The general comparison can remain available when you ask for it.

## Scheduling

Ask for this brief when you need it. The published kit has no brief work count, so the [scheduler recipes](https://github.com/warmhub-labs/streams-skills/tree/main/recipes) cannot wake the brief job when a new or revised brief is due. Summary and primer counts are measures of those jobs.

## Run receipt

See the [observed on-request brief and readback](../receipts.md#briefs). That run used a saved-item anchor.
