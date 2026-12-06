# Meaning search over a file: what was observed

Observed on a throwaway graph on 28 November 2026 (times US Eastern) with `src/search-probe.ts`, using the graph owner's sign-in. The probe wrote three records under one made-up resource name built by `src/probe-graph.ts`.

- **control:** a record with passage A ("The lighthouse keeper catalogued every migrating heron…") in a field, written 23:15:42;
- **file:** a WarmHub File (`client.file.create`, shape `File`, `text/plain`, 2,485 bytes) whose bytes alone hold passage B ("A cooperative of beekeepers in the valley traded wax candles…") between filler, written 23:15:43 and reported `ready`;
- **twin:** a record with passage B in a field, written 23:33:41, added after the first look showed the control ranking first for every query in vector mode, which alone could not show a match by meaning.

The search at 23:33:44, 18 minutes after the file was written and 3 seconds after the twin; each cell is the record's rank in the top 10, or absent:

| Query | Mode | control (A in a field) | twin (B in a field) | file (B only in its bytes) |
|---|---|---|---|---|
| A, paraphrased: "someone at a coastal tower recording birds in notebooks through the cold season" | vector | #1 | absent | absent |
| | hybrid | #4 | absent | absent |
| | text | absent | absent | absent |
| B, paraphrased: "honey farmers bartering for fixes to hillside walls damaged by high water" | vector | #2 | #1 | absent |
| | hybrid | #4 | #1 | absent |
| | text | absent | absent | absent |
| A's exact words | vector | #1 | #2 | absent |
| | hybrid | #1 | absent | absent |
| | text | #1 | absent | absent |
| B's exact words | vector | #2 | #1 | absent |
| | hybrid | #2 | #1 | absent |
| | text (1 result) | absent | #1 | absent |
| The file's name | vector | absent | absent | #1 |
| | hybrid | absent | absent | #1 |
| | text | #2 | #3 | #1 |
| Unrelated ("rolling back a failed container deployment in a cluster") | all three | absent | absent | absent |

The same search at 23:16 and at 23:30 (before the twin) had the file absent for every query but its name.

**The real shape, read only, at about 23:45:** the probe records above are shapeless. On the same graph, a paraphrase of words about 1,500 characters into an existing `AcquiredRepresentation`'s `extract` (an `html-article` text of a public blog post, read there by the kit on 27 November) found that record first in vector and hybrid modes and fifth in text mode. The query was "keeping two implementations equivalent was hard because the reference library kept shifting and the model answered identical prompts differently". The script was a one-off and is not kept.

**What it shows:** WarmHub's search, in all three modes, reaches a record's fields and a File's name, and did not reach the words inside a File's bytes within 18 minutes. A field is searchable by meaning within seconds of being written. Not tested: a File of another media type (PDF, Markdown), a wait longer than 18 minutes, or a File's own data fields.

**What it means for text depth:** words that should be found by meaning have to be in a record's field. Full text kept in a File would be kept, not searched; whatever an agent should find by meaning (the opening, a summary as `Commentary`, the source's own abstract) belongs in a field.
