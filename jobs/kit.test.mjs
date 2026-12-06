import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { exampleKitConfig } from "./kit.mjs";

test("only opens a dedicated throwaway configuration with an explicit token file", () => {
  const path = join(mkdtempSync(join(tmpdir(), "streams-kit-guard-")), "kit.json");
  const env = { EXAMPLE_GRAPH: "sample/streams-examples-http", STREAMS_KIT_CONFIG: path };
  const config = { org: "sample", graph: "streams-examples-http" };
  writeFileSync(path, JSON.stringify({ ...config, graph: "streams.capture", tokenFile: "test-reference" }));
  expect(() => exampleKitConfig(env)).toThrow("same throwaway graph");
  expect(() => exampleKitConfig({ ...env, EXAMPLE_GRAPH: "sample/streams.capture" })).toThrow("dedicated throwaway");

  writeFileSync(path, JSON.stringify(config));
  expect(() => exampleKitConfig(env)).toThrow("graph-scoped token file");
  expect(() => exampleKitConfig({ ...env, STREAMS_KIT_CONFIG: "kit.json" })).toThrow("absolute path");

  writeFileSync(path, JSON.stringify({ ...config, tokenFile: "test-reference" }));
  expect(exampleKitConfig(env)).toBe(path);
});
