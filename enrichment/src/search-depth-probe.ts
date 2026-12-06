/**
 * How deep into one long field does WarmHub's search reach?
 *
 *   tsx enrichment/src/search-depth-probe.ts write    # once
 *   tsx enrichment/src/search-depth-probe.ts search   # as often as indexing needs
 *   tsx enrichment/src/search-depth-probe.ts clear    # retract what `write` wrote
 *
 * Writes only to the throwaway graph `WARMHUB_ORG`/`WARMHUB_GRAPH` names (see `probe-graph.ts`). Everything is made up. Three passages, each
 * placed in three long `AcquiredRepresentation` extracts of about 64,000 characters: near character 1,500,
 * 20,000 and 60,000. The rest of each extract is filler about something else. Two controls: a twin for each
 * passage (a record whose extract is the passage alone), and one long record of filler with no passage. A
 * query is a paraphrase, so a hit is by meaning; a long record is judged only where the twin is found, since
 * until then indexing may simply not have run.
 */
import { createHash } from "node:crypto";
import { WarmHubClient } from "@warmhub/sdk-ts";
import { probeGraph, representationName, resourceName } from "./probe-graph.js";

const target = probeGraph();
const ORG = target.org;
const GRAPH = target.graph;
const KIND = "markdown";
const LENGTH = 64_000;
export const DEPTHS = [1_500, 20_000, 60_000] as const;

export const PASSAGES = [
  {
    key: "clockmaker",
    passage: "A retired clockmaker in the mountain village repaired the church bell's striking mechanism using gears cut from an old bicycle.",
    paraphrase: "an elderly horologist mended a chapel chime with parts taken from a pushbike",
    exact: "clockmaker church bell striking mechanism bicycle gears"
  },
  {
    key: "orchard",
    passage: "The orchard's oldest pear trees were grafted with cuttings smuggled across the border inside a hollow walking stick.",
    paraphrase: "fruit growers hid twigs in a cane to sneak them over the frontier and splice them onto their most ancient stock",
    exact: "pear trees grafted cuttings smuggled hollow walking stick"
  },
  {
    key: "quarry",
    passage: "Divers mapping the flooded quarry found a narrow-gauge locomotive still coupled to three ore wagons on the bottom.",
    paraphrase: "people swimming underwater in an abandoned pit discovered a small mining train with its carts attached",
    exact: "divers flooded quarry narrow-gauge locomotive ore wagons"
  }
] as const;

const UNRELATED = "rolling back a failed container deployment in a cluster";

/** Made-up prose about a weather station's log, different for each seed, so no two long records share their filler. */
const filler = (seed: number, length: number): string => {
  const subjects = ["The morning reading", "The barometer", "The rain gauge", "The north vane", "The evening reading", "The spare thermometer", "The station log", "The relief observer"];
  const verbs = ["showed", "recorded", "noted", "gave", "reported", "confirmed", "listed", "marked"];
  const objects = ["a steady westerly", "light drizzle before noon", "a falling pressure", "clear skies after dusk", "frost on the lower field", "a brief squall", "no change from the day before", "mist until mid-morning"];
  const tails = ["and nothing else of note.", "as the week before.", "which the ledger already expected.", "and the entry was initialled.", "with the usual margin of error.", "and the page was turned."];
  // Kept in 32 bits: a product past 2^53 loses its low bits, and every pick is then the first of its list.
  let state = (Math.imul(seed, 2654435761) + 1) >>> 0;
  const pick = <T>(from: ReadonlyArray<T>): T => {
    state = (Math.imul(state, 1103515245) + 12345) >>> 0;
    // The high bits: the low ones of this generator repeat quickly.
    return from[(state >>> 16) % from.length] as T;
  };
  let text = "";
  while (text.length < length) text += `${pick(subjects)} ${pick(verbs)} ${pick(objects)} ${pick(tails)} `;
  return text.slice(0, length);
};

/** A long text with the passage starting at `depth`, on its own paragraph. */
const longText = (seed: number, passage: string | undefined, depth: number): string => {
  if (passage === undefined) return filler(seed, LENGTH);
  const before = filler(seed, depth - 2);
  return `${before}\n\n${passage}\n\n${filler(seed + 1000, LENGTH - before.length - passage.length - 4)}`;
};

interface ProbeRecord {
  readonly label: string;
  readonly resource: string;
  readonly representation: string;
  readonly extract: string;
}

export const probeRecords = (): Array<ProbeRecord> => {
  const records: Array<ProbeRecord> = [];
  PASSAGES.forEach((p, i) => {
    // Search reaches a record's name, so the name is a number and says nothing of what the passage is about.
    const resource = resourceName("spike", ["search-depth", `passage-${i + 1}`]);
    records.push({ label: `${p.key} twin`, resource, representation: representationName(resource, KIND, "twin"), extract: p.passage });
    DEPTHS.forEach((depth, j) => {
      records.push({
        label: `${p.key} at ${depth}`,
        resource,
        representation: representationName(resource, KIND, `at-${depth}`),
        extract: longText(i * 10 + j + 1, p.passage, depth)
      });
    });
  });
  const resource = resourceName("spike", ["search-depth", "passage-0"]);
  records.push({ label: "filler only", resource, representation: representationName(resource, KIND), extract: longText(99, undefined, 0) });
  return records;
};

const connect = async (): Promise<WarmHubClient> => target.sdk;

const write = async (sdk: WarmHubClient): Promise<void> => {
  const records = probeRecords();
  const resources = [...new Set(records.map((r) => r.resource))];
  const made = await sdk.commit.apply(
    ORG,
    GRAPH,
    "Search-depth probe, made-up resources",
    resources.map((name) => ({
      operation: "add" as const,
      name,
      shapes: ["ResourceReference"],
      skipExisting: true,
      data: {
        canonicalLocator: `https://search-depth.example/${name.split("/").at(-1)}`,
        providerKey: "spike",
        availabilityStatus: "unknown",
        classificationState: "settled"
      }
    }))
  );
  console.log("resources:", made.operations.map((o: { status: string }) => o.status).join(" "));
  // One commit a record: nine of them are 64,000 characters each.
  for (const record of records) {
    const result = await sdk.commit.apply(ORG, GRAPH, `Search-depth probe, ${record.label}`, [
      {
        operation: "add",
        name: record.representation,
        shapes: ["AcquiredRepresentation"],
        skipExisting: true,
        data: {
          source: record.resource,
          representationKind: KIND,
          mimeType: "text/markdown",
          contentHash: createHash("sha256").update(record.extract).digest("hex"),
          extract: record.extract,
          producedBy: "search-depth probe 1"
        }
      }
    ]);
    const at = record.extract.indexOf(PASSAGES.find((p) => record.extract.includes(p.passage))?.passage ?? "\u0000");
    console.log(`${record.label} | ${record.representation} | ${record.extract.length} characters | passage at ${at} | ${JSON.stringify(result.operations.map((o: { status: string }) => o.status))}`);
  }
};

const search = async (sdk: WarmHubClient): Promise<void> => {
  const records = probeRecords();
  console.log(`searched at ${new Date().toISOString()}`);
  console.log("| Passage | Query | Mode | twin | at 1,500 | at 20,000 | at 60,000 | best long record of another passage | filler only | results |");
  console.log("|---|---|---|---|---|---|---|---|---|---|");
  const queries = [
    ...PASSAGES.flatMap((p) => [
      { key: p.key as string, kind: "paraphrase", query: p.paraphrase as string },
      { key: p.key as string, kind: "its own words", query: p.exact as string }
    ]),
    { key: "none", kind: "unrelated", query: UNRELATED }
  ];
  for (const q of queries) {
    for (const mode of ["vector", "hybrid", "text"] as const) {
      try {
        const result = await sdk.thing.search(ORG, GRAPH, q.query, { mode, limit: 20 });
        const names = (result.items ?? []).map((i: { name?: string }) => i.name ?? "?");
        const rank = (label: string): string => {
          const name = records.find((r) => r.label === label)?.representation ?? "";
          return names.indexOf(name) < 0 ? "absent" : `#${names.indexOf(name) + 1}`;
        };
        // The long records that do not hold this query's passage. Were one to rank with those that do, length and
        // not the passage would be what was found.
        const others = records
          .filter((r) => r.label.includes(" at ") && !r.label.startsWith(`${q.key} `))
          .map((r) => names.indexOf(r.representation))
          .filter((at) => at >= 0);
        const bestOther = others.length === 0 ? "absent" : `#${Math.min(...others) + 1}`;
        const cells = q.key === "none" ? ["-", "-", "-", "-"] : [rank(`${q.key} twin`), ...DEPTHS.map((d) => rank(`${q.key} at ${d}`))];
        console.log(`| ${q.key} | ${q.kind} | ${mode} | ${cells.join(" | ")} | ${bestOther} | ${rank("filler only")} | ${names.length} |`);
      } catch (err) {
        console.log(`| ${q.key} | ${q.kind} | ${mode} | error: ${err instanceof Error ? err.message.slice(0, 120) : "unknown"} |`);
      }
    }
  }
};

/** Retracts every record this probe wrote, so that a changed probe is not searched beside an earlier one. */
const clear = async (sdk: WarmHubClient): Promise<void> => {
  const records = probeRecords();
  const names = [...records.map((r) => r.representation), ...new Set(records.map((r) => r.resource))];
  const result = await sdk.commit.apply(ORG, GRAPH, "Search-depth probe, its records retracted", names.map((name) => ({ operation: "retract" as const, name })));
  console.log(result.operations.map((o: { status: string }) => o.status).join(" "));
};

/** The first ten names for one paraphrase, to see what else ranks. Names only. */
const top = async (sdk: WarmHubClient): Promise<void> => {
  for (const mode of ["vector", "hybrid"] as const) {
    const result = await sdk.thing.search(ORG, GRAPH, PASSAGES[1].paraphrase, { mode, limit: 10 });
    console.log(mode, (result.items ?? []).map((i: { name?: string }) => i.name ?? "?").join(" | "));
  }
};

const verb = process.argv[2];
if (verb === "write") await write(await connect());
else if (verb === "top") await top(await connect());
else if (verb === "clear") await clear(await connect());
else if (verb === "search") await search(await connect());
else console.error("write, search or clear");
