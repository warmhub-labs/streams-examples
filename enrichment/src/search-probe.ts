/**
 * Does WarmHub's meaning search reach a file's content, or only a record's fields?
 *
 *   tsx enrichment/src/search-probe.ts write    # once: one record with a passage in a field, one File with another
 *   tsx enrichment/src/search-probe.ts write-twin  # passage B in a record field as well (added second)
 *   tsx enrichment/src/search-probe.ts search   # as often as indexing needs: paraphrase queries, all three modes
 *
 * Writes only to the throwaway graph `WARMHUB_ORG`/`WARMHUB_GRAPH` names (see `probe-graph.ts`). The control is a record
 * whose field holds passage A; the subject is a File whose bytes alone hold passage B. A query is a paraphrase,
 * not the passage's words, so a hit is by meaning. B is judged only once A is found: until then, indexing may
 * simply not have run.
 */
import { WarmHubClient } from "@warmhub/sdk-ts";
import { probeGraph, representationName, resourceName } from "./probe-graph.js";

const target = probeGraph();
const ORG = target.org;
const GRAPH = target.graph;

const RESOURCE = resourceName("spike", ["meaning-search-probe"]);
export const CONTROL = representationName(RESOURCE, "field-text");
export const SUBJECT = representationName(RESOURCE, "file-text");
/** Passage B in a record field, added second as a sharper control: B's paraphrase should find it, by meaning. */
export const TWIN = representationName(RESOURCE, "field-text", "twin");

const PASSAGE_A =
  "The lighthouse keeper catalogued every migrating heron by the colour of its leg bands, filling eleven ledgers over one winter.";
const PASSAGE_B =
  "A cooperative of beekeepers in the valley traded wax candles for repairs to their stone terraces after the spring floods.";
const FILLER = "Nothing else in this file is about anything in particular. ".repeat(20);

const QUERIES = [
  { for: "A (record field)", query: "someone at a coastal tower recording birds in notebooks through the cold season" },
  { for: "B (file only)", query: "honey farmers bartering for fixes to hillside walls damaged by high water" },
  { for: "A, exact words", query: "lighthouse keeper heron ledgers" },
  { for: "B, exact words", query: "beekeepers wax candles stone terraces" },
  { for: "the file by its name", query: "meaning-search-probe file-text" },
  { for: "neither (unrelated)", query: "rolling back a failed container deployment in a cluster" }
] as const;

const connect = async (): Promise<WarmHubClient> => target.sdk;

const writeTwin = async (sdk: WarmHubClient): Promise<void> => {
  const twin = await sdk.commit.apply(ORG, GRAPH, "Spike 268: meaning search twin, passage B in a record field", [
    { operation: "add", name: TWIN, shapes: [], data: { extract: PASSAGE_B }, skipExisting: true }
  ]);
  console.log("twin:", JSON.stringify(twin.operations));
};

const write = async (sdk: WarmHubClient): Promise<void> => {
  const control = await sdk.commit.apply(ORG, GRAPH, "Spike 268: meaning search control, a passage in a record field", [
    { operation: "add", name: CONTROL, shapes: [], data: { extract: PASSAGE_A }, skipExisting: true }
  ]);
  console.log("control:", JSON.stringify(control.operations));
  const bytes = new TextEncoder().encode(`${FILLER}\n\n${PASSAGE_B}\n\n${FILLER}`);
  const file = await sdk.file.create(ORG, GRAPH, { name: SUBJECT, file: new Blob([bytes], { type: "text/plain" }), message: "Spike 268: meaning search subject, a passage only in a file's bytes" });
  console.log("file:", JSON.stringify(file));
};

const search = async (sdk: WarmHubClient): Promise<void> => {
  for (const q of QUERIES) {
    for (const mode of ["vector", "hybrid", "text"] as const) {
      try {
        const result = await sdk.thing.search(ORG, GRAPH, q.query, { mode, limit: 10 });
        const names = (result.items ?? []).map((i: { name?: string }) => i.name ?? "?");
        const at = (n: string): string => (names.indexOf(n) < 0 ? "absent" : `#${names.indexOf(n) + 1}`);
        console.log(`${q.for} | ${mode} | control ${at(CONTROL)} | twin ${at(TWIN)} | file ${at(SUBJECT)} | of ${names.length}`);
      } catch (err) {
        console.log(`${q.for} | ${mode} | error ${err instanceof Error ? err.message.slice(0, 160) : "unknown"}`);
      }
    }
  }
};

const sdk = await connect();
const verb = process.argv[2];
if (verb === "write") await write(sdk);
else if (verb === "write-twin") await writeTwin(sdk);
else if (verb === "search") await search(sdk);
else console.error("write or search");
