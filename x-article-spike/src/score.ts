/**
 * Text normalisation, scoring, and byte/hash measurement matching
 * `enrichment/src/score.ts`.
 */
import { createHash } from "node:crypto";
import { decodeEntities } from "@warmhub/streams-kit";

/** Words and their order, and nothing else: tags, link targets, entities, case, spacing and punctuation gone. */
export const normalise = (text: string): string =>
  decodeEntities(text.replace(/<\/?[a-zA-Z][^<>]*>/g, " ").replace(/\]\([^)\s]*\)/g, "]"))
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");

export interface ExpectedFields {
  readonly title: string | null;
  readonly author: string | null;
  readonly passage: string | null;
}

export interface FieldScores {
  readonly passage: boolean | null;
  readonly title: boolean | null;
  readonly author: boolean | null;
}

const holds = (haystack: string, needle: string | null): boolean | null => {
  if (needle === null) return null;
  const target = normalise(needle);
  return target !== "" && haystack.includes(target);
};

export const scoreText = (
  bodyOutput: string,
  expected: ExpectedFields,
  metadataOutput: string = bodyOutput
): FieldScores => {
  const plainBody = normalise(bodyOutput);
  const plainMetadata = normalise(metadataOutput);
  return {
    passage: holds(plainBody, expected.passage),
    title: holds(plainMetadata, expected.title),
    author: holds(plainMetadata, expected.author)
  };
};

export const measureText = (
  output: string
): { readonly bytes: number; readonly chars: number; readonly sha256: string } => ({
  bytes: new TextEncoder().encode(output).length,
  chars: [...output].length,
  sha256: createHash("sha256").update(output, "utf8").digest("hex")
});
