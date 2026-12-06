import { runKit } from "@warmhub/streams-kit";
import { exampleKitConfig } from "../kit.mjs";

try {
  const { briefs, complete } = await runKit({
    configPath: exampleKitConfig(),
    profile: {
      job: "composite-summarizer",
      authorLane: "example-reader",
      mode: "interactive",
      capabilities: { writeKinds: [] },
    },
  }, (kit) => kit.read.briefs({ about: process.argv[2] ?? "topic/http-caching" }));
  console.log(JSON.stringify({
    complete,
    briefs: briefs.length,
    savedItemsUsed: briefs.map((brief) => brief.builtFrom.length),
    evidenceRepresentations: briefs.map((brief) => brief.groundedIn.length),
  }));
  if (!complete || briefs.length === 0) process.exitCode = 1;
} catch {
  console.error("Could not read briefs from the configured throwaway graph.");
  process.exitCode = 1;
}
