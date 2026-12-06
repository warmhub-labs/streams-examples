/**
 * Scoring one arm's output against one item, the same way for every arm (BAR.md, "Scoring one row").
 */
import { decodeEntities } from "@warmhub/streams-kit";

/** Words and their order, and nothing else: tags, link targets, entities, case, spacing and punctuation gone. */
export const normalise = (text: string): string =>
  // Only what looks like a tag: a lone `<` in converted mathematics ("a < b") must not take the text up to the next `>`.
  decodeEntities(text.replace(/<\/?[a-zA-Z][^<>]*>/g, " ").replace(/\]\([^)\s]*\)/g, "]"))
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");

export interface Expected {
  readonly title: string | null;
  readonly author: string | null;
  readonly passage: string | null;
}

export interface Score {
  readonly passage: boolean | null;
  readonly title: boolean | null;
  readonly author: boolean | null;
}

const holds = (haystack: string, needle: string | null): boolean | null =>
  needle === null ? null : haystack.includes(normalise(needle));

export const score = (output: string, expected: Expected): Score => {
  const plain = normalise(output);
  return { passage: holds(plain, expected.passage), title: holds(plain, expected.title), author: holds(plain, expected.author) };
};

export interface Size {
  readonly bytes: number;
  readonly chars: number;
  /** Characters ÷ 4, for every arm. An estimate: no tokenizer is run. */
  readonly tokensEstimate: number;
}

export const sizeOf = (output: string): Size => ({
  bytes: new TextEncoder().encode(output).length,
  chars: [...output].length,
  tokensEstimate: Math.ceil([...output].length / 4)
});
