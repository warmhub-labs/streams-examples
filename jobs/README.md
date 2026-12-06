# Try the Streams jobs

Start with four public repositories. Three are useful for a question about HTTP caching and one gives the agent a chance to set an unrelated save aside. The same saves let you see what each job adds, and how a choice in one job changes what another has to work with.

## Set up a private throwaway graph

Use Node 22 or later and pnpm 10, as the repository's checks do. From the repository root:

```sh
pnpm install --frozen-lockfile
npx skills add warmhub-labs/streams-skills -g
```

Choose a private, disposable graph you own, with the Streams shapes installed. Use a graph name beginning with `streams-examples-`. For a fresh graph, sign in to Streams for the Downloads page and use a capture client in a separate browser profile. At **Choose where saves go**, edit the graph name to your new throwaway name and confirm the destination. The capture client creates the private graph and installs the shapes. Leave your usual capture-client destination alone. [Streams downloads (sign-in required)](https://streams.warmhub.io/downloads)

These examples need the **save** path as well as the **agent** path. Kit 0.3.1 connects an agent to an existing graph. The separate capture-client provisioning step makes the fresh-graph examples possible.

Set `EXAMPLE_GRAPH` to the exact `org/graph` and choose dedicated config and token paths in your owner-only Streams Kit configuration directory. Sign in to the kit with the graph explicitly named:

```sh
export EXAMPLE_GRAPH='your-org/streams-examples-http'
export STREAMS_KIT_CONFIG="$HOME/.config/streams-kit/streams-examples-http.json"
npx -y @warmhub/streams-kit@^0.3.1 login \
  --graph "$EXAMPLE_GRAPH" --agent streams-example \
  --config "$STREAMS_KIT_CONFIG" \
  --token-file "$HOME/.config/streams-kit/streams-examples-http.token"
```

Approve the connection for the exact throwaway graph in the browser. A capture credential is a separate, short-lived PAT scoped to exactly this graph with `repo:read` and `repo:write`. If you already have a WarmHub CLI sign-in with access to the initialized scratch graph, it can issue one. Follow the [WarmHub CLI documentation](https://docs.warmhub.ai/cli-reference/overview/) for setup. Pass the credential as `CAPTURE_TOKEN` from your secret manager or capture the token creation output without displaying it:

```sh
export CAPTURE_TOKEN="$(
  wh token create --name "streams-example-seed-$(date +%s)" \
    --scope "$EXAMPLE_GRAPH=repo:read,repo:write" --expires 1d --json |
  node -e 'const d=JSON.parse(require("node:fs").readFileSync(0,"utf8"));if(!d.token)process.exit(1);process.stdout.write(d.token)'
)"
node jobs/seed.mjs "$EXAMPLE_GRAPH"
unset CAPTURE_TOKEN
```

The seed shows three counts. A successful first pass shows four saves. A repeat checks the same capture receipt and will surface any pending or refused items. Run the seed once per throwaway graph. The sample pages are listed in [the fixture](fixtures.json).

```sh
node jobs/kit.mjs health '{}'
```

The job commands use the installed published kit and check both graph settings before invoking it. Run your agent from this repository with the same environment. Use interactive mode for a one-off run and for anything you ask the agent to keep in your words. Use the checks in each example to confirm what it wrote.

## Run the examples

Run the [scheduled run](scheduled-run/README.md) first so the text is available. Try [summaries](summaries/README.md) and [topics](topics/README.md). Adopt the example topic if you want to use it for [primers](primers/README.md) and [briefs](briefs/README.md). Try [lists](lists/README.md) when you have a concrete reason to select two saves.

The web-app locations in each example tell you where those results normally appear. The hosted app is connected to your capture graph. Verify these throwaway runs with the kit readback shown in each example.

The [public scheduler recipes](https://github.com/warmhub-labs/streams-skills/tree/main/recipes) show launchd, cron and systemd, Orca bots, and Claude routines. Try a job by hand first. Start a model-driven schedule only after you have asked your agent to keep a standing instruction for that job, including the limit you want. Each model-driven wake checks for work before starting your agent.
