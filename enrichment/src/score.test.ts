import { describe, expect, it } from "vitest";
import { normalise, score, sizeOf } from "./score.js";

describe("the spike's scoring", () => {
  it("ignores what conversion changes and keeps the words in order", () => {
    const passage = "won't produce a link that exfiltrates data";
    expect(score("<p>won’t pro-\nduce a <em>link</em> that ex&#173;filtrates data</p>", { title: null, author: null, passage }).passage).toBe(true);
    expect(score("| won’t produce<br>a [link](https://e.org/x) that\nexfiltrates data |", { title: null, author: null, passage }).passage).toBe(true);
    expect(score("PDF: won't pro-\nduce a link that exfil-\ntrates data", { title: null, author: null, passage }).passage).toBe(true);
  });

  it("keeps the words after a lone less-than sign", () => {
    // Found on ReAct's HTML version: "x < y" in mathematics swallowed the text up to a later ">".
    expect(score("where x < y holds. The passage is here. Then a > b.", { title: null, author: null, passage: "The passage is here" }).passage).toBe(true);
  });

  it("turns ligatures into letters", () => {
    expect(normalise("ﬁnite")).toBe("finite");
  });

  it("does not score an author the source does not name", () => {
    expect(score("anything", { title: "Quick start", author: null, passage: "x" }).author).toBeNull();
  });

  it("misses words out of order", () => {
    expect(score("data exfiltrates that link", { title: null, author: null, passage: "link that exfiltrates data" }).passage).toBe(false);
  });

  it("estimates tokens as characters over four", () => {
    expect(sizeOf("abcdé")).toEqual({ bytes: 6, chars: 5, tokensEstimate: 2 });
  });
});
