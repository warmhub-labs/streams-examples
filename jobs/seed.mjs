import { pathToFileURL } from "node:url";
import { WarmHubClient } from "@warmhub/sdk-ts";
import { isExampleGraph } from "./kit.mjs";
import fixture from "./fixtures.json" with { type: "json" };

const service = "https://streams.warmhub.io";
const capturePath = `/v1/captures/${fixture.captureId}`;

export function matchesCaptureScope(identity, graph) {
  const allowed = ["repo:read", "repo:write"];
  if (
    identity?.authenticated !== true ||
    identity.authMethod !== "pat" ||
    !Array.isArray(identity.scopes) ||
    identity.scopes.length === 0 ||
    !identity.scopes.every((scope) =>
      scope?.resource === graph &&
      scope.redactedResource !== true &&
      Array.isArray(scope.permissions) &&
      scope.permissions.every((permission) => allowed.includes(permission))
    )
  ) return false;

  const permissions = new Set(identity.scopes.flatMap((scope) => scope.permissions));
  return allowed.every((permission) => permissions.has(permission));
}

async function checkDestination(graph, token) {
  const [org, name] = graph.split("/");
  const client = new WarmHubClient({
    apiUrl: "https://api.warmhub.ai",
    auth: { getToken: async () => token },
  });
  const identity = await client.auth.whoami();
  if (!matchesCaptureScope(identity, graph)) return false;
  const destination = await client.graph.get(org, name);
  return destination.visibility === "private" && !destination.archivedAt &&
    destination.orgName === org && destination.name === name;
}

function countReceipt(body, graph) {
  const expected = new Set(fixture.items.map(({ itemId }) => itemId));
  const allowed = ["saved", "accepted", "retryable", "needs-attention", "rejected"];
  if (
    body?.schemaVersion !== "capture.v1" ||
    body.issuer !== "service" ||
    body.target?.connectionId !== graph ||
    body.captureId !== fixture.captureId ||
    !Array.isArray(body.items) ||
    body.items.length !== expected.size ||
    !body.items.every((item) => expected.delete(item?.itemId) && allowed.includes(item.state))
  ) throw new Error("The capture service returned an unexpected fixture receipt.");

  const counts = { saved: 0, pending: 0, refused: 0 };
  for (const { state } of body.items) {
    if (state === "saved") counts.saved++;
    else if (state === "accepted" || state === "retryable") counts.pending++;
    else counts.refused++;
  }
  return counts;
}

export async function seedExamples(graph, token, send = fetch, destination = checkDestination) {
  if (!isExampleGraph(graph)) {
    throw new Error("Name an explicit throwaway as org/streams-examples-NAME.");
  }
  if (typeof token !== "string" || !/^\S+$/.test(token.trim())) {
    throw new Error("Supply a graph-scoped capture token through CAPTURE_TOKEN.");
  }
  if (!await destination(graph, token.trim()).catch(() => false)) {
    throw new Error("The capture token and private throwaway graph did not pass the destination check.");
  }

  const sendRequest = async (method, path, payload) => {
    try {
      const response = await send(new URL(path, service), {
        method,
        redirect: "error",
        headers: { authorization: `Bearer ${token.trim()}`, "content-type": "application/json" },
        signal: AbortSignal.timeout(30_000),
        ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
      });
      return { status: response.status, body: await response.json().catch(() => undefined) };
    } catch {
      throw new Error("Capture outcome unknown. Run again to check the receipt before retrying.");
    }
  };

  // The request id and payload stay fixed so a retry cannot add another save.
  const previous = await sendRequest("GET", `${capturePath}/receipt`);
  let result;
  if (previous.status === 404 && previous.body?.error === "CAPTURE_NOT_FOUND") {
    result = await sendRequest("POST", "/v1/captures", {
      schemaVersion: "capture.v1",
      client: { captureId: fixture.captureId, adapter: "cli" },
      target: { connectionId: graph },
      capturedAt: fixture.capturedAt,
      items: fixture.items,
    });
  } else if (previous.status === 200) {
    const counts = countReceipt(previous.body, graph);
    if (!counts.pending) return counts;
    result = await sendRequest("POST", `${capturePath}/reconcile`);
  } else {
    throw new Error(`Capture receipt lookup failed (HTTP ${previous.status}).`);
  }
  if (![200, 201, 202].includes(result.status)) {
    throw new Error(`Capture request failed (HTTP ${result.status}). Check the receipt before retrying.`);
  }
  return countReceipt(result.body, graph);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const counts = await seedExamples(process.argv[2], process.env.CAPTURE_TOKEN);
    console.log(JSON.stringify(counts));
    if (counts.saved !== fixture.items.length) process.exitCode = 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
