/**
 * What the two search probes need from a graph: where to write, a client, and two record names.
 *
 * The probes write made-up records, so they write only to the throwaway graph you name in `WARMHUB_ORG` and
 * `WARMHUB_GRAPH`, with no default, and refuse a graph named `streams.capture`. `WARMHUB_TOKEN` is a token that
 * may write there; `WARMHUB_API_URL` defaults to WarmHub's.
 */
import { WarmHubClient } from "@warmhub/sdk-ts";

export interface ProbeGraph {
  readonly org: string;
  readonly graph: string;
  readonly sdk: WarmHubClient;
}

export const probeGraph = (): ProbeGraph => {
  const org = process.env["WARMHUB_ORG"];
  const graph = process.env["WARMHUB_GRAPH"];
  const token = process.env["WARMHUB_TOKEN"];
  if (!org || !graph || !token) {
    throw new Error("Set WARMHUB_ORG and WARMHUB_GRAPH to a throwaway graph, and WARMHUB_TOKEN to a token that may write there.");
  }
  if (graph === "streams.capture") throw new Error("Refusing a capture graph: name a throwaway graph.");
  const apiUrl = process.env["WARMHUB_API_URL"] ?? "https://api.warmhub.ai";
  return { org, graph, sdk: new WarmHubClient({ apiUrl, auth: { getToken: async () => token } }) };
};

/**
 * A resource's name and a representation's, as Streams names them. Every segment the probes pass is already
 * plain (letters, digits, `.`, `_`, `-`), which Streams keeps as it is, so no hashing is needed here.
 */
const plainSegment = (segment: string): string => {
  if (!/^[A-Za-z0-9._-]+$/.test(segment) || /^[.-]|[.-]$/.test(segment)) {
    throw new Error(`Not a plain name segment: ${segment}`);
  }
  return segment;
};

export const resourceName = (providerKey: string, providerPath: ReadonlyArray<string>): string =>
  ["resource", providerKey, ...providerPath].map(plainSegment).join("/");

export const representationName = (resource: string, kind: string, variant?: string): string =>
  ["rep", resource.replace(/^resource\//, ""), plainSegment(kind), ...(variant !== undefined ? [plainSegment(variant)] : [])].join("/");
