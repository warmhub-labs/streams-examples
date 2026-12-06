import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";

export function isExampleGraph(graph) {
  return typeof graph === "string" &&
    /^[a-zA-Z0-9][a-zA-Z0-9._-]*\/streams-examples-[a-z0-9][a-z0-9-]*$/.test(graph);
}

export function exampleKitConfig(env = process.env) {
  const graph = env.EXAMPLE_GRAPH;
  if (!isExampleGraph(graph)) {
    throw new Error("Set EXAMPLE_GRAPH to your dedicated throwaway org/graph.");
  }
  const path = env.STREAMS_KIT_CONFIG;
  if (!path || !isAbsolute(path)) {
    throw new Error("Set STREAMS_KIT_CONFIG to the absolute path of the throwaway kit configuration.");
  }
  let config;
  try {
    config = JSON.parse(readFileSync(path, "utf8"));
  } catch {
    throw new Error("The selected kit configuration could not be read.");
  }
  if (!config || typeof config.org !== "string" || typeof config.graph !== "string" ||
      `${config.org}/${config.graph}` !== graph) {
    throw new Error("The kit configuration must name the same throwaway graph as EXAMPLE_GRAPH.");
  }
  if (typeof config.tokenFile !== "string" || !config.tokenFile.trim()) {
    throw new Error("An example configuration needs its own graph-scoped token file.");
  }
  return path;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    exampleKitConfig();
    const [command, ...args] = process.argv.slice(2);
    if (!command || ["login", "agent-token"].includes(command)) {
      throw new Error("Pass a kit job or read command. Set up credentials separately.");
    }
    const kit = fileURLToPath(new URL("../node_modules/@warmhub/streams-kit/dist/bin.js", import.meta.url));
    const run = spawnSync(process.execPath, [kit, command, ...args], { stdio: "inherit" });
    process.exitCode = run.status ?? 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}
