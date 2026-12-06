# Keep a primer for HTTP caching

“What should an agent know before writing a shared-cache test?” A primer gives a new agent a short explanation it can find by asking a plain question. The keeper reads authoritative public sources and uses relevant saved items to make the explanation useful for your work. A topic page shows the primer when you use Streams with your own capture graph. The example's throwaway graph is read back with the kit.

## Run it once

Complete [the throwaway graph setup](../README.md) and install the public [primer keeper skill](https://github.com/warmhub-labs/streams-skills/tree/main/skills/streams-primer-keeper). Use the published `@warmhub/streams-kit@^0.3.1` through the example's graph check.

1. Use the example's HTTP caching topic. You can request a draft for a proposed topic by selecting one fixture save explicitly. For the regular keeper workflow, adopt the topic and run the [topics example](../topics/README.md) so it can find the relevant saves by topic. The fixture includes HTTP core, an executable cache test suite, and HTTP extension specifications. The unrelated JavaScript proposals give the topic and primer jobs something to leave out.
2. Ask your own agent to run the primer keeper skill once, interactively, for this topic. Have it read the related saves and research primary sources such as [RFC 9111](https://www.rfc-editor.org/rfc/rfc9111.html) and [HTTP Cache Tests](https://github.com/http-tests/cache-tests). Ask for one cue a developer could use without knowing the topic name.
3. Ask the agent to read back the short read and tell you what would be different for an agent about to implement a test. It should also tell you whether it is a draft.

```sh
node jobs/kit.mjs primer_read '{"topic":"http-caching","depth":"short"}'
```

If you choose to adopt the draft, tell the agent in conversation. It carries your words with `primer_set` for the exact version you read. After adoption, ask a fresh agent to find it by cue with `primer_find`. A draft can be read by topic and is absent from find results.

## Steer it

Try giving the keeper a question from your work. For example, tell it to lead with testable conditions for serving a stale response, and to omit a general explanation of what a cache is. The agent keeps the words you actually said through `instruction_set` with `appliesTo` set to `primer-keeper`, and cites the applied instruction when it writes. Compare the short read with what a generic introduction would have given you. If a primer already exists and you want it revised, ask for that explicitly.

## Schedule it

Choose a [scheduler recipe](https://github.com/warmhub-labs/streams-skills/tree/main/recipes) for your host. Tell the agent how often to check and how many primers it may work on per run, and ask it to keep those words as a standing instruction before setup. Gate the wake on `work-check --kind primer` and let your agent follow the installed skill on exit 0. An exit of 10 means there is no work. Adopt or dispute drafts in the conversation.

## Run receipt

See the [observed draft, adoption, and cue readback](../receipts.md#primers).
