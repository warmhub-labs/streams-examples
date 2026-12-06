/**
 * The kit's polite fetch, kept whole, with the answer's bytes kept as well.
 *
 * `makePoliteFetch` hands back text, decoded as a page: a PDF does not survive it. Rather than write a second
 * polite fetch, this gives it a `fetch` that keeps a copy of each successful answer's bytes, so every pause,
 * redirect check, time limit and header is still the kit's. (A finding for the kit: text depth of a PDF needs
 * the polite fetch to be able to return bytes.)
 */
import {
  type FetchDeps,
  type PoliteLimits,
  POLITE_LIMITS,
  TEXT_USER_AGENT,
  liveFetchDeps,
  makePoliteFetch
} from "@warmhub/streams-kit";

/** A scan can be large (the Shannon scan is 18 MB) and slow to send. */
export const SPIKE_LIMITS: PoliteLimits = {
  ...POLITE_LIMITS,
  longerPauseMs: { "arxiv.org": 15000, "export.arxiv.org": 15000 },
  timeoutMs: 90000,
  mostBytes: 32 * 1024 * 1024
};

export type ByteAnswer =
  | { readonly ok: true; readonly address: string; readonly mediaType: string; readonly bytes: Uint8Array; readonly cut: boolean }
  | { readonly ok: false; readonly why: string };

export const makeByteFetch = (deps: FetchDeps = liveFetchDeps, limits: PoliteLimits = SPIKE_LIMITS) => {
  let kept: Promise<ArrayBuffer> | undefined;
  const keeping: FetchDeps = {
    ...deps,
    fetch: async (input, init) => {
      const response = await deps.fetch(input, init);
      if (response.status >= 200 && response.status < 300) kept = response.clone().arrayBuffer();
      return response;
    }
  };
  const polite = makePoliteFetch(keeping, limits, TEXT_USER_AGENT);
  // One request at a time, so `kept` always belongs to the answer being returned.
  let queue: Promise<unknown> = Promise.resolve();
  return (address: string, accept: string): Promise<ByteAnswer> => {
    const next = queue.then(async (): Promise<ByteAnswer> => {
      kept = undefined;
      const answer = await polite(address, accept);
      if (!answer.ok) return { ok: false, why: answer.why };
      if (kept === undefined) return { ok: false, why: "unreachable" };
      return { ok: true, address: answer.address, mediaType: answer.mediaType, bytes: new Uint8Array(await kept), cut: answer.cut };
    });
    queue = next.catch(() => undefined);
    return next;
  };
};

export type ByteFetch = ReturnType<typeof makeByteFetch>;

export const isPdf = (answer: { mediaType: string; bytes: Uint8Array }): boolean =>
  answer.mediaType === "application/pdf" || new TextDecoder().decode(answer.bytes.slice(0, 5)) === "%PDF-";

export const asText = (bytes: Uint8Array): string => new TextDecoder("utf-8").decode(bytes);
