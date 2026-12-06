# Counts from the worked examples

The initial runs (scheduled run, first summary, topic proposal, primer draft, and on-request brief) used published Streams Kit 0.3.0 on a private throwaway graph. Follow-up interactive runs (steered summary, topic adoption and claims, bounded list opening and placements, primer adoption and cue search) used published Streams Kit 0.3.1 on the same graph. The seed accepted all four public fixture saves, and the graph also held six earlier test saves. Model jobs select the fixture items described in their own examples.

## Scheduled run

The request was to make the four new saves readable. A disposable macOS launchd job woke the published `scheduled-run` at its configured minute and was unloaded after the wake. The run took 12.5 seconds and exited 0.

| Step | Observed |
|---|---|
| Resource enrichment | Looked at seven resources, wrote four metadata records, and skipped three addresses ineligible for a public read. |
| Text acquisition | Looked at four resources and wrote four text records. Left one without a converter and two without a provider credential. |
| Title fill | Filled four titles and reported none left from the candidates. |

## Summaries

The initial request was to summarize one saved repository so a reader could decide whether its test suite would help investigate shared cache behavior. The kit handed the agent one complete saved README. The agent wrote one summary. A second read of the same selection showed one summarized and zero left.

In the follow-up steering run, the person kept one standing instruction scoped to the summarizer in their own words. The agent wrote one steered summary foregrounding test coverage and source-stated limitations for one saved repository, and readback for that selection confirmed one summarized and zero left.

## Topics

The initial request was to propose a subject for the protocol and test saves. One topic proposal was written, and zero topic claims were written before adoption.

After the person adopted that proposed topic in their own words, the topic keeper evaluated all four public fixture saves. It wrote two positive topic claims and two explicit no-topic-fit decisions, leaving zero of the four fixture saves remaining on readback.

## Lists

After the person opened one bounded attention list with capacity two in their own words, the list keeper evaluated all four public fixture saves. It placed two items in order (`2` held, `0` room remaining) and recorded two explicit no-open-list-fit decisions (one when the list was at its bound and one outside the charter), leaving zero of the four fixture saves remaining on readback. Because the hosted app has no list page yet, readback used the kit.

## Primers

The initial request was to explain what to check when a shared cache has a stale response and cannot reach the origin. The agent wrote one primer draft (`builtFrom: 1`, `state: "draft"`) using one saved resource and an external standard. A direct short read returned the draft, and a complete cue search returned zero matches before adoption.

After the person read the draft and adopted version 1 in their own words, readback showed the primer adopted and served (`version: 1`, `adopted: [1]`). Fresh cue searches then returned one match for the adopted version (`complete: true`, `searchComplete: true`) on both an exact stored cue and a plain-language paraphrase.

## Briefs

The request was to compare two saved sources and decide which to use when testing a shared cache. The agent wrote one on-request brief anchored to one of the saves. The readback found one brief linked to two saves and grounded in two acquired representations. A brief-specific scheduler count remains unavailable.
