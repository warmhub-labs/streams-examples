# How deep into a long field search reaches: what was observed

Observed on a throwaway graph on 29 November 2026 with `src/search-depth-probe.ts`, using the graph owner's sign-in. The first probe left open whether words deep in a long `extract` are reached as well as words near its start. [First search probe](search-probe.md)

## What was written

Everything is made up. All records are real `AcquiredRepresentation` records of kind `markdown`, each under a made-up `ResourceReference`, with names built by `src/probe-graph.ts`.

- **Three passages**, one sentence each: a clockmaker and a church bell, an orchard and smuggled cuttings, divers and a flooded quarry.
- **Nine long records.** Each passage sits in three extracts of 64,000 characters, starting at character 1,500, 20,000 and 60,000. The rest of each extract is filler about a weather station's log: about 840 sentences a record, about 730 of them distinct, drawn differently for every record.
- **Three twins**, one a passage: a record whose extract is the passage and nothing else.
- **One long record of filler only**, with no passage.

A record's name holds a number and never a word from its passage (`rep/spike/search-depth/passage-1/markdown/at-1500`), because search reaches names. Each query is either a paraphrase that shares no noun, verb or adjective with its passage, or the passage's own content words.

Written at 16:38:18 UTC.

## The table

Searched at 16:38:39 UTC, 21 seconds after the last write, top 20. Each cell is a record's rank, or absent. Two more searches over the next two minutes gave the same rank in every cell.

| Passage | Query | Mode | twin | at 1,500 | at 20,000 | at 60,000 | best long record of another passage | filler only |
|---|---|---|---|---|---|---|---|---|
| clockmaker | paraphrase | vector | #1 | #4 | #3 | #2 | #5 | #12 |
| | | hybrid | #1 | #4 | #2 | #3 | #5 | #11 |
| | | text | absent | absent | absent | absent | absent | absent |
| | its own words | vector | #1 | #4 | #3 | #2 | #5 | #16 |
| | | hybrid | #1 | #4 | #3 | #2 | #9 | #20 |
| | | text (8 results) | #1 | #8 | #6 | #7 | absent | absent |
| orchard | paraphrase | vector | #1 | #6 | #4 | #3 | #9 | #19 |
| | | hybrid | #16 | #4 | #3 | #2 | #5 | #13 |
| | | text | absent | absent | absent | absent | absent | absent |
| | its own words | vector | #1 | #9 | #4 | #3 | absent | absent |
| | | hybrid | #1 | #5 | #3 | #2 | #6 | absent |
| | | text (14 results) | #1 | #9 | #8 | #7 | #12 | absent |
| quarry | paraphrase | vector | #1 | **absent** | **absent** | #4 | absent | absent |
| | | hybrid | #5 | **absent** | **absent** | #9 | absent | absent |
| | | text | absent | absent | absent | absent | absent | absent |
| | its own words | vector | #1 | #5 | #4 | #2 | #12 | absent |
| | | hybrid | #1 | #5 | #4 | #3 | #6 | #12 |
| | | text (14 results) | #1 | #6 | #4 | #3 | #5 | #12 |
| none | unrelated ("rolling back a failed container deployment in a cluster") | all three | | | | | absent | absent |

## What it shows

- **Search reaches to character 60,000.** The record with the passage at 60,000 was in the top 20 in all twelve vector and hybrid rows, between second and ninth, and every time ahead of every long record that does not hold the passage.
- **Being deep did not cost rank; being early did.** In all twelve vector and hybrid rows the record with the passage at 60,000 ranked ahead of the one with it at 1,500. In vector mode the order was 60,000, then 20,000, then 1,500 in every row where all three were found. Why is **not identified**: nothing here shows how the platform turns a long field into what it searches. The passage at 60,000 is 4,000 characters from the field's end, so "near the end" and "deep" are not told apart by this probe.
- **A paraphrase of words inside a long field is not reliably found.** For one passage of three (the quarry), the paraphrase did not find the records with the passage at 1,500 or 20,000 in the top 20, in vector or hybrid mode, though the same search found its twin first. The passage's own words found all three depths for every passage.
- **The passage alone is found more surely than the passage in a long field.** The twin was first in ten of the twelve vector and hybrid rows (fifth and sixteenth in the other two, both hybrid). The long records came behind it wherever both were found, except in the orchard's hybrid paraphrase row.
- **Long records are weakly told apart.** A long record holding a different passage often ranked one or two places behind those holding the right one. These records are mostly the same kind of filler; real documents differ far more.
- **Text mode reaches the passage's own words at every depth** and, as expected, finds no paraphrase.

## What it means for text depth

Cutting a paper's text at the field's limit loses nothing to search that the field could have held: the last characters of a full field were reached. But a long field is a poor place to be found by meaning: one paraphrase in three missed its passage at two of the three depths. So the words an agent should find a saved item by belong in a short field of their own, which is what the metadata record's abstract already is for a paper. This is evidence for splitting a long text into passages, which was not built or tried here.

## How far to trust it

- **A first run of this probe was thrown away.** Its filler generator overflowed and wrote nearly one sentence 840 times in each record (7 to 17 distinct sentences), so its long records were nearly identical to one another. On that run every passage was found at every depth. It was retracted, the generator fixed and checked, and the table above is from the rerun. Before that, an earlier set whose record names held words from the passages was also retracted.
- Three passages is a small sample, and one of the three behaved differently from the other two.
- Hybrid ranks depend on how many results are asked for: the same query with a limit of 10 put the orchard's twin third, not sixteenth. Every cell above is with a limit of 20.
- The graph holds other records, among them the first probe's and a few real public test items, and they take ranks: for the orchard's paraphrase the first probe's twin (beekeepers and stone terraces) ranked second in vector mode.
- Not tested: real documents; another language; a graph of the real one's size; several passages in one field; a passage in the middle of the last 4,000 characters against one at the very end.

## Left on the throwaway graph

The seventeen records under `resource/spike/search-depth/` and `rep/spike/search-depth/`. `tsx enrichment/src/search-depth-probe.ts clear` retracts them.
