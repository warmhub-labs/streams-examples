import { createHash } from "node:crypto";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import * as os from "node:os";
import { fileURLToPath } from "node:url";
import { WarmHubClient } from "@warmhub/sdk-ts";

export const CAPTURE_SCHEMA_VERSION = "capture.v1";
export const DEFAULT_CAPTURE_SERVICE_URL = "https://streams.warmhub.io";
export const DEFAULT_CAPTURE_API_URL = "https://api.warmhub.ai";
export const DEFAULT_CAPTURE_ADAPTER = "cli";

export const CAPTURE_ADAPTERS = [
  "ios-shortcut",
  "ios-share-extension",
  "android-share",
  "webextension",
  "mac-menubar",
  "reminders-import",
  "x-bookmarks-import",
  "slack-import",
  "paste-form",
  "cli",
];

const ADAPTER_SET = new Set(CAPTURE_ADAPTERS);
const SERVICE_ITEM_STATES = new Set([
  "saved",
  "accepted",
  "retryable",
  "needs-attention",
  "rejected",
]);
const CAPTURE_PERMISSIONS = ["repo:read", "repo:write"];

const MAX_CAPTURE_ITEMS = 20;
const MAX_CAPTURE_TITLE = 2048;
const MAX_CAPTURE_NOTE = 16_000;
const MAX_CAPTURE_SUPPLIED_TEXT = 4_000;
const MAX_EXTERNAL_RECORD_ID = 256;
const SEND_TIMEOUT_MS = 30_000;
const MAX_SEND_ATTEMPTS = 4;

const ISO_DATETIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;
const GRAPH_HINT_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*\/[A-Za-z0-9][A-Za-z0-9._-]*$/;

export const EXIT = {
  done: 0,
  other: 1,
  refused: 2,
};

export function shortHash(value, length = 16) {
  return createHash("sha256").update(value).digest("hex").slice(0, length);
}

/** Deterministic UUID matching `@warmhub/streams-kit`'s `importCaptureId`. */
export function importCaptureId(adapter, externalRecordId, revision) {
  const hex = createHash("sha256")
    .update(`${adapter}\n${externalRecordId}\n${revision}`)
    .digest("hex");
  const variant = ((Number.parseInt(hex.slice(16, 17), 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export function validateServiceUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, message: "service URL must be a valid URL" };
  }
  const isLoopback =
    parsed.protocol === "http:" &&
    (parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost");
  if (parsed.protocol !== "https:" && !isLoopback) {
    return {
      ok: false,
      message: "service URL must use https:// (except http://127.0.0.1 or http://localhost)",
    };
  }
  return { ok: true, url: parsed.origin + parsed.pathname.replace(/\/+$/, "") };
}

function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function trimmedOptional(value) {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed === "" ? undefined : trimmed;
}

function cutText(value, max) {
  const trimmed = trimmedOptional(value);
  if (trimmed === undefined) return undefined;
  return trimmed.length > max ? trimmed.slice(0, max) : trimmed;
}

function parseHttpUrl(raw) {
  const trimmed = trimmedOptional(raw);
  if (trimmed === undefined) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return undefined;
    return parsed.href;
  } catch {
    return undefined;
  }
}

function isIsoDateTime(value) {
  return ISO_DATETIME_RE.test(value) && !Number.isNaN(Date.parse(value));
}

function uniqueTerms(raw) {
  if (raw === undefined) return { ok: true, value: undefined };
  if (!Array.isArray(raw)) return { ok: false };
  const terms = [];
  const seen = new Set();
  for (const entry of raw) {
    if (typeof entry !== "string") return { ok: false };
    const trimmed = entry.trim();
    if (trimmed === "" || seen.has(trimmed)) continue;
    seen.add(trimmed);
    terms.push(trimmed);
  }
  return { ok: true, value: terms.length > 0 ? terms : undefined };
}

function boundExternalId(raw) {
  return raw.length <= MAX_EXTERNAL_RECORD_ID
    ? raw
    : `${raw.slice(0, MAX_EXTERNAL_RECORD_ID - 17)}-${shortHash(raw, 16)}`;
}

function expandHome(rawPath) {
  if (rawPath === "~") return os.homedir();
  if (rawPath.startsWith("~/")) return path.join(os.homedir(), rawPath.slice(2));
  return rawPath;
}

function buildCaptureItem(raw, index, externalRecordId) {
  const url = parseHttpUrl(raw.url);
  if (url === undefined) {
    return { ok: false, reason: "invalid-url" };
  }
  let discoveredVia;
  if (raw.discoveredVia !== undefined) {
    discoveredVia = parseHttpUrl(raw.discoveredVia);
    if (discoveredVia === undefined) {
      return { ok: false, reason: "invalid-discovered-via" };
    }
  }
  const tagsResult = uniqueTerms(raw.tags);
  if (!tagsResult.ok) return { ok: false, reason: "invalid-tags" };
  const intentsResult = uniqueTerms(raw.intents);
  if (!intentsResult.ok) return { ok: false, reason: "invalid-intents" };

  if (raw.title !== undefined && typeof raw.title !== "string") {
    return { ok: false, reason: "invalid-title" };
  }
  if (raw.note !== undefined && typeof raw.note !== "string") {
    return { ok: false, reason: "invalid-note" };
  }
  if (raw.suppliedText !== undefined && typeof raw.suppliedText !== "string") {
    return { ok: false, reason: "invalid-supplied-text" };
  }

  const title = cutText(raw.title, MAX_CAPTURE_TITLE);
  const userNote = cutText(raw.note, MAX_CAPTURE_NOTE);
  const suppliedText = cutText(raw.suppliedText, MAX_CAPTURE_SUPPLIED_TEXT);

  return {
    ok: true,
    item: {
      itemId: `item-${index + 1}`,
      input: {
        kind: "url",
        value: url,
        ...(title !== undefined ? { title } : {}),
      },
      ...(userNote !== undefined ? { userNote } : {}),
      ...(suppliedText !== undefined ? { suppliedText } : {}),
      ...(discoveredVia !== undefined ? { discoveredVia } : {}),
      externalRecordId,
      ...(tagsResult.value !== undefined ? { tags: [...tagsResult.value] } : {}),
      ...(intentsResult.value !== undefined ? { intents: [...intentsResult.value] } : {}),
    },
  };
}

function compileOneRecord(raw, connectionId) {
  if (!isRecord(raw)) {
    return { ok: false, reason: "invalid-record" };
  }
  const hasUrl = raw.url !== undefined;
  const hasItems = raw.items !== undefined;
  if (hasUrl && hasItems) {
    return { ok: false, reason: "ambiguous-record" };
  }
  if (!hasUrl && !hasItems) {
    return { ok: false, reason: "missing-items" };
  }

  const savedAt = trimmedOptional(raw.savedAt);
  if (savedAt === undefined) {
    return { ok: false, reason: "missing-saved-at" };
  }
  if (!isIsoDateTime(savedAt)) {
    return { ok: false, reason: "invalid-saved-at" };
  }

  const adapter =
    raw.adapter === undefined ? DEFAULT_CAPTURE_ADAPTER : trimmedOptional(raw.adapter);
  if (adapter === undefined || !ADAPTER_SET.has(adapter)) {
    return { ok: false, reason: "invalid-adapter" };
  }

  let externalRecordId;
  let rawItems;

  if (hasItems) {
    if (!Array.isArray(raw.items) || raw.items.length === 0) {
      return { ok: false, reason: "missing-items" };
    }
    if (raw.items.length > MAX_CAPTURE_ITEMS) {
      return { ok: false, reason: "too-many-items" };
    }
    if (raw.items.some((entry) => !isRecord(entry))) {
      return { ok: false, reason: "invalid-item" };
    }
    rawItems = raw.items;
    externalRecordId = trimmedOptional(raw.externalRecordId);
    if (externalRecordId === undefined) {
      return { ok: false, reason: "missing-external-record-id" };
    }
  } else {
    const parsedUrl = parseHttpUrl(raw.url);
    if (parsedUrl === undefined) {
      return { ok: false, reason: "invalid-url" };
    }
    rawItems = [raw];
    if (raw.externalRecordId !== undefined) {
      externalRecordId = trimmedOptional(raw.externalRecordId);
      if (externalRecordId === undefined) {
        return { ok: false, reason: "invalid-external-record-id" };
      }
    } else {
      externalRecordId = boundExternalId(parsedUrl);
    }
  }

  if (externalRecordId.length > MAX_EXTERNAL_RECORD_ID) {
    return { ok: false, reason: "external-record-id-too-long" };
  }

  const revision = raw.revision === undefined ? savedAt : trimmedOptional(raw.revision);
  if (revision === undefined) {
    return { ok: false, reason: "invalid-revision" };
  }

  const items = [];
  for (let i = 0; i < rawItems.length; i += 1) {
    const built = buildCaptureItem(rawItems[i], i, externalRecordId);
    if (!built.ok) {
      return { ok: false, reason: built.reason };
    }
    items.push(built.item);
  }

  return {
    ok: true,
    request: {
      schemaVersion: CAPTURE_SCHEMA_VERSION,
      client: {
        captureId: importCaptureId(adapter, externalRecordId, revision),
        adapter,
      },
      capturedAt: savedAt,
      target: { connectionId },
      items,
    },
  };
}

export function parseCaptureInput(inputText) {
  const trimmed = inputText.trim();
  if (trimmed === "") {
    return { entries: [], linesRead: 0, invalidJsonLines: 0 };
  }
  if (trimmed.startsWith("[")) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return { entries: parsed, linesRead: parsed.length, invalidJsonLines: 0 };
      }
    } catch {
      return { entries: [], linesRead: 1, invalidJsonLines: 1 };
    }
  }

  const entries = [];
  let linesRead = 0;
  let invalidJsonLines = 0;
  for (const line of inputText.split(/\r?\n/)) {
    const lineTrimmed = line.trim();
    if (lineTrimmed === "") continue;
    linesRead += 1;
    try {
      entries.push(JSON.parse(lineTrimmed));
    } catch {
      invalidJsonLines += 1;
    }
  }
  return { entries, linesRead, invalidJsonLines };
}

export function compileCaptureBatch(inputText, targetGraph = "dry-run/graph") {
  const parsed = parseCaptureInput(inputText);
  const requests = [];
  const invalidReasons = {};
  const byAdapter = {};
  let validItems = 0;
  let invalidLines = parsed.invalidJsonLines;
  let title = 0;
  let note = 0;
  let tags = 0;
  let intents = 0;
  let discoveredVia = 0;
  let suppliedText = 0;

  if (parsed.invalidJsonLines > 0) {
    invalidReasons["invalid-json"] = parsed.invalidJsonLines;
  }

  for (const entry of parsed.entries) {
    const compiled = compileOneRecord(entry, targetGraph);
    if (!compiled.ok) {
      invalidLines += 1;
      invalidReasons[compiled.reason] = (invalidReasons[compiled.reason] ?? 0) + 1;
      continue;
    }
    requests.push(compiled.request);
    const adapter = compiled.request.client.adapter;
    byAdapter[adapter] = (byAdapter[adapter] ?? 0) + 1;
    validItems += compiled.request.items.length;
    for (const item of compiled.request.items) {
      if (item.input.title !== undefined) title += 1;
      if (item.userNote !== undefined) note += 1;
      if (item.tags !== undefined) tags += 1;
      if (item.intents !== undefined) intents += 1;
      if (item.discoveredVia !== undefined) discoveredVia += 1;
      if (item.suppliedText !== undefined) suppliedText += 1;
    }
  }

  return {
    requests,
    summary: {
      mode: "dry-run",
      linesRead: parsed.linesRead,
      recordsRead: parsed.entries.length,
      validRequests: requests.length,
      validItems,
      invalidLines,
      invalidReasons,
      byAdapter,
      carries: { title, note, tags, intents, discoveredVia, suppliedText },
    },
  };
}

export function matchesCaptureScope(identity, graph) {
  if (!identity?.authenticated || identity.authMethod !== "pat") return false;
  if (!Array.isArray(identity.scopes) || identity.scopes.length === 0) return false;
  const granted = new Set();
  for (const scope of identity.scopes) {
    if (scope?.redactedResource === true || scope?.resource !== graph) return false;
    if (!Array.isArray(scope.permissions) || scope.permissions.length === 0) return false;
    for (const permission of scope.permissions) {
      if (!CAPTURE_PERMISSIONS.includes(permission)) return false;
      granted.add(permission);
    }
  }
  return CAPTURE_PERMISSIONS.every((permission) => granted.has(permission));
}

export function isServiceAccountIdentity(identity) {
  if (!identity?.authenticated) return false;
  if (typeof identity.identityWref === "string" && identity.identityWref.includes("/service-accounts/")) {
    return true;
  }
  if (typeof identity.tokenName === "string" && identity.tokenName.startsWith("streams-agent-")) {
    return true;
  }
  return false;
}

export async function verifyCaptureDestination(
  graph,
  token,
  apiUrl = DEFAULT_CAPTURE_API_URL,
  clientOverride,
) {
  if (!GRAPH_HINT_RE.test(graph)) {
    return {
      ok: false,
      exitCode: EXIT.refused,
      reason: "invalid-graph",
      message: "graph must be formatted as <org>/<graph>",
    };
  }
  const apiCheck = validateServiceUrl(apiUrl);
  if (!apiCheck.ok) {
    return {
      ok: false,
      exitCode: EXIT.refused,
      reason: "invalid-api-url",
      message: apiCheck.message,
    };
  }

  const [org, graphName] = graph.split("/");
  const client =
    clientOverride ??
    new WarmHubClient({
      apiUrl: apiCheck.url,
      auth: { getToken: async () => token },
    });

  let identity;
  try {
    identity = await client.auth.whoami();
  } catch (err) {
    return {
      ok: false,
      exitCode: EXIT.other,
      reason: "whoami-failed",
      message: `could not verify capture token with WarmHub: ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  if (!identity?.authenticated) {
    return {
      ok: false,
      exitCode: EXIT.refused,
      reason: "unauthenticated",
      message: "capture token was rejected by WarmHub; mint a short-lived personal capture token and retry",
    };
  }

  if (isServiceAccountIdentity(identity)) {
    return {
      ok: false,
      exitCode: EXIT.refused,
      reason: "service-account-token",
      message:
        "capture refused a service-account agent token; use a short-lived personal capture token scoped to this graph so saves belong to your own account",
    };
  }

  if (!matchesCaptureScope(identity, graph)) {
    return {
      ok: false,
      exitCode: EXIT.refused,
      reason: "wrong-scope",
      message: `capture token must be a personal PAT scoped strictly to ${graph} with repo:read and repo:write`,
    };
  }

  try {
    const destination = await client.graph.get(org, graphName);
    if (
      (destination.archivedAt !== undefined && destination.archivedAt !== null) ||
      destination.orgName !== org ||
      destination.name !== graphName
    ) {
      return {
        ok: false,
        exitCode: EXIT.refused,
        reason: "invalid-graph-destination",
        message: `target graph ${graph} is archived or did not match`,
      };
    }
  } catch (err) {
    return {
      ok: false,
      exitCode: EXIT.refused,
      reason: "graph-unreachable",
      message: `could not inspect target graph ${graph}: ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  return { ok: true, graph };
}

function inspectReceiptBody(body, expectedGraph, expectedCaptureId) {
  if (!isRecord(body)) return { ok: false };
  if (
    body.schemaVersion !== CAPTURE_SCHEMA_VERSION ||
    body.issuer !== "service" ||
    body.captureId !== expectedCaptureId ||
    !isRecord(body.target) ||
    body.target.connectionId !== expectedGraph ||
    !Array.isArray(body.items) ||
    body.items.length === 0
  ) {
    return { ok: false };
  }
  let allSaved = true;
  let anyPending = false;
  let anyRefused = false;
  for (const item of body.items) {
    if (!isRecord(item) || typeof item.state !== "string" || !SERVICE_ITEM_STATES.has(item.state)) {
      return { ok: false };
    }
    if (item.state !== "saved") allSaved = false;
    if (item.state === "accepted" || item.state === "retryable") anyPending = true;
    if (item.state === "needs-attention" || item.state === "rejected") anyRefused = true;
  }
  return { ok: true, saved: allSaved, pending: anyPending, refused: anyRefused };
}

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function sendCaptureBatch(
  requests,
  options,
  batchStats = {},
  deps = {},
) {
  const serviceCheck = validateServiceUrl(options.serviceUrl ?? DEFAULT_CAPTURE_SERVICE_URL);
  if (!serviceCheck.ok) {
    return {
      exitCode: EXIT.refused,
      report: {
        mode: "send",
        graph: options.graph,
        service: options.serviceUrl ?? DEFAULT_CAPTURE_SERVICE_URL,
        validRequests: requests.length,
        validItems: requests.reduce((sum, req) => sum + req.items.length, 0),
        invalidLines: batchStats.invalidLines ?? 0,
        attempted: 0,
        saved: 0,
        alreadySaved: 0,
        pending: 0,
        refused: 0,
        failed: 0,
        stoppedReason: "invalid-service-url",
      },
    };
  }

  const service = serviceCheck.url;
  const apiUrl = options.apiUrl ?? DEFAULT_CAPTURE_API_URL;
  const verifyFn = deps.verifyDestination ?? verifyCaptureDestination;
  const verification = await verifyFn(options.graph, options.token, apiUrl);
  const totalItems = requests.reduce((sum, req) => sum + req.items.length, 0);
  if (!verification.ok) {
    return {
      exitCode: verification.exitCode,
      report: {
        mode: "send",
        graph: options.graph,
        service,
        validRequests: requests.length,
        validItems: totalItems,
        invalidLines: batchStats.invalidLines ?? 0,
        attempted: 0,
        saved: 0,
        alreadySaved: 0,
        pending: 0,
        refused: 0,
        failed: 0,
        stoppedReason: verification.reason,
      },
    };
  }

  const fetchFn = deps.fetch ?? globalThis.fetch;
  const sleepFn = deps.sleep ?? defaultSleep;
  const slice =
    options.limit !== undefined && Number.isFinite(options.limit)
      ? requests.slice(0, Math.max(0, options.limit))
      : requests;

  const callService = async (method, reqPath, payload) => {
    try {
      const response = await fetchFn(`${service}${reqPath}`, {
        method,
        redirect: "error",
        headers: {
          authorization: `Bearer ${options.token}`,
          "content-type": "application/json",
          accept: "application/json",
        },
        signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
        ...(payload !== undefined ? { body: JSON.stringify(payload) } : {}),
      });
      const body = await response.json().catch(() => undefined);
      return { ok: true, status: response.status, body };
    } catch {
      return { ok: false };
    }
  };

  let attempted = 0;
  let saved = 0;
  let alreadySaved = 0;
  let pending = 0;
  let refused = 0;
  let failed = 0;
  let stoppedReason;

  for (const req of slice) {
    attempted += 1;
    const captureId = req.client.captureId;
    const receiptPath = `/v1/captures/${encodeURIComponent(captureId)}/receipt`;
    const reconcilePath = `/v1/captures/${encodeURIComponent(captureId)}/reconcile`;
    let settled = false;
    let sentInThisRun = false;

    for (let attempt = 1; attempt <= MAX_SEND_ATTEMPTS; attempt += 1) {
      const receiptLookup = await callService("GET", receiptPath);
      if (!receiptLookup.ok) {
        if (attempt === MAX_SEND_ATTEMPTS) {
          failed += 1;
          stoppedReason = "unreachable";
          break;
        }
        await sleepFn(500 * 2 ** (attempt - 1));
        continue;
      }

      if (receiptLookup.status === 401) {
        failed += 1;
        stoppedReason = "401-unauthorized";
        break;
      }

      let writeResult;
      if (
        receiptLookup.status === 404 &&
        isRecord(receiptLookup.body) &&
        receiptLookup.body.error === "CAPTURE_NOT_FOUND"
      ) {
        sentInThisRun = true;
        writeResult = await callService("POST", "/v1/captures", req);
      } else if (receiptLookup.status === 200) {
        const inspected = inspectReceiptBody(receiptLookup.body, options.graph, captureId);
        if (!inspected.ok) {
          failed += 1;
          stoppedReason = "unreadable-receipt";
          break;
        }
        if (inspected.saved) {
          if (sentInThisRun) saved += 1;
          else alreadySaved += 1;
          settled = true;
          break;
        }
        if (inspected.refused && !inspected.pending) {
          refused += 1;
          settled = true;
          break;
        }
        sentInThisRun = true;
        writeResult = await callService("POST", reconcilePath);
      } else if (receiptLookup.status === 429 || receiptLookup.status >= 500) {
        if (attempt === MAX_SEND_ATTEMPTS) {
          failed += 1;
          stoppedReason = `http-${receiptLookup.status}`;
          break;
        }
        await sleepFn(500 * 2 ** (attempt - 1));
        continue;
      } else {
        failed += 1;
        stoppedReason = `receipt-http-${receiptLookup.status}`;
        break;
      }

      if (!writeResult.ok) {
        if (attempt === MAX_SEND_ATTEMPTS) {
          failed += 1;
          stoppedReason = "unreachable";
          break;
        }
        await sleepFn(500 * 2 ** (attempt - 1));
        continue;
      }

      if (writeResult.status === 401) {
        failed += 1;
        stoppedReason = "401-unauthorized";
        break;
      }

      if (writeResult.status === 200 || writeResult.status === 201 || writeResult.status === 202) {
        const inspected = inspectReceiptBody(writeResult.body, options.graph, captureId);
        if (!inspected.ok) {
          failed += 1;
          stoppedReason = "unreadable-receipt";
          break;
        }
        if (inspected.saved) {
          saved += 1;
          settled = true;
          break;
        }
        if (inspected.refused && !inspected.pending) {
          refused += 1;
          settled = true;
          break;
        }
        if (attempt === MAX_SEND_ATTEMPTS) {
          pending += 1;
          settled = true;
          break;
        }
        await sleepFn(500 * 2 ** (attempt - 1));
        continue;
      }

      if (writeResult.status >= 400 && writeResult.status < 500 && writeResult.status !== 429) {
        refused += 1;
        settled = true;
        break;
      }

      if (attempt === MAX_SEND_ATTEMPTS) {
        failed += 1;
        stoppedReason = `http-${writeResult.status}`;
        break;
      }
      await sleepFn(500 * 2 ** (attempt - 1));
    }

    if (!settled && stoppedReason !== undefined) {
      break;
    }
  }

  const exitCode =
    stoppedReason !== undefined || failed > 0 || refused > 0 || pending > 0 ? EXIT.other : EXIT.done;

  return {
    exitCode,
    report: {
      mode: "send",
      graph: options.graph,
      service,
      validRequests: requests.length,
      validItems: totalItems,
      invalidLines: batchStats.invalidLines ?? 0,
      attempted,
      saved,
      alreadySaved,
      pending,
      refused,
      failed,
      ...(stoppedReason !== undefined ? { stoppedReason } : {}),
    },
  };
}

export function formatCaptureUsage(usagePrefix = "node import/capture.mjs") {
  return [
    `usage: ${usagePrefix} [--file <path>] [--dry-run | --send --graph <org/graph> (--token-file <path> | CAPTURE_TOKEN)] [--service <url>] [--limit <n>] [--api-url <url>]`,
    "",
    "Validate and submit saves from JSONL or a JSON array as capture.v1 requests.",
    "Dry-run by default: reads input, computes deterministic captureIds, checks schemas, and prints counts only.",
  ].join("\n");
}

export function parseCaptureArgs(argv, env = process.env) {
  let filePath;
  let send = false;
  let sawDryRun = false;
  let graph;
  let tokenFile;
  let serviceUrl = env.STREAMS_CAPTURE_URL?.trim() || DEFAULT_CAPTURE_SERVICE_URL;
  let apiUrl = env.WARMHUB_API_URL?.trim() || DEFAULT_CAPTURE_API_URL;
  let limit;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "-h" || arg === "--help") return { kind: "help" };
    if (arg === "--dry-run") {
      sawDryRun = true;
      continue;
    }
    if (arg === "--send") {
      send = true;
      continue;
    }
    if (!arg.startsWith("--")) {
      return { kind: "error", message: `unexpected argument: ${arg}` };
    }
    const value = argv[i + 1];
    if (value === undefined || value.startsWith("--")) {
      return { kind: "error", message: `flag ${arg} requires a value` };
    }
    i += 1;
    switch (arg) {
      case "--file":
        filePath = value.trim();
        break;
      case "--graph":
        graph = value.trim();
        break;
      case "--token-file":
        tokenFile = value.trim();
        break;
      case "--service":
        serviceUrl = value.trim();
        break;
      case "--api-url":
        apiUrl = value.trim();
        break;
      case "--limit":
        if (!/^\d+$/.test(value.trim()) || Number(value.trim()) < 1) {
          return { kind: "error", message: "limit must be a positive whole number" };
        }
        limit = Number(value.trim());
        break;
      default:
        return { kind: "error", message: `unknown flag: ${arg}` };
    }
  }

  if (send && sawDryRun) {
    return { kind: "error", message: "pass either --dry-run or --send, not both" };
  }
  if (send && (graph === undefined || !GRAPH_HINT_RE.test(graph))) {
    return { kind: "error", message: "--send requires --graph <org>/<graph>" };
  }
  if (graph !== undefined && !GRAPH_HINT_RE.test(graph)) {
    return { kind: "error", message: "graph must be formatted as <org>/<graph>" };
  }
  const serviceCheck = validateServiceUrl(serviceUrl);
  if (!serviceCheck.ok) return { kind: "error", message: serviceCheck.message };
  const apiCheck = validateServiceUrl(apiUrl);
  if (!apiCheck.ok) return { kind: "error", message: apiCheck.message };

  return {
    kind: "ok",
    args: {
      ...(filePath !== undefined ? { filePath: expandHome(filePath) } : {}),
      send,
      ...(graph !== undefined ? { graph } : {}),
      ...(tokenFile !== undefined ? { tokenFile: expandHome(tokenFile) } : {}),
      serviceUrl: serviceCheck.url,
      apiUrl: apiCheck.url,
      ...(limit !== undefined ? { limit } : {}),
    },
  };
}

async function defaultReadStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

async function defaultStatMode(filePath) {
  try {
    return (await fs.stat(filePath)).mode;
  } catch {
    return undefined;
  }
}

export async function runCaptureCli(argv, options = {}) {
  const env = options.env ?? process.env;
  const stdout = options.stdout ?? ((line) => console.log(line));
  const stderr = options.stderr ?? ((line) => console.error(line));
  const readFile = options.readFile ?? ((p) => fs.readFile(p, "utf8"));
  const statMode = options.statMode ?? defaultStatMode;

  const parsed = parseCaptureArgs(argv, env);
  if (parsed.kind === "help") {
    stdout(formatCaptureUsage(options.usagePrefix));
    return EXIT.done;
  }
  if (parsed.kind === "error") {
    stderr(`refused (bad-request): ${parsed.message}`);
    return EXIT.refused;
  }

  const args = parsed.args;
  let rawInput;
  try {
    rawInput =
      args.filePath !== undefined
        ? await readFile(args.filePath)
        : (options.stdinText ?? (await defaultReadStdin()));
  } catch (err) {
    stderr(`error (read-failed): could not read capture input: ${err instanceof Error ? err.message : String(err)}`);
    return EXIT.other;
  }

  const compiled = compileCaptureBatch(rawInput, args.graph ?? "dry-run/graph");
  if (!args.send) {
    stdout(JSON.stringify(compiled.summary, null, 2));
    return compiled.summary.invalidLines > 0 ? EXIT.refused : EXIT.done;
  }

  if (compiled.summary.invalidLines > 0) {
    stderr(`refused (invalid-input): ${compiled.summary.invalidLines} invalid line(s) in capture input`);
    stdout(JSON.stringify(compiled.summary, null, 2));
    return EXIT.refused;
  }

  let token;
  if (args.tokenFile !== undefined) {
    if (process.platform !== "win32") {
      const mode = await statMode(args.tokenFile);
      if (mode === undefined) {
        stderr("refused (missing-token-file): could not stat --token-file");
        return EXIT.refused;
      }
      if ((mode & 0o077) !== 0) {
        stderr("refused (token-file-permissions): --token-file must be owner-only (chmod 600)");
        return EXIT.refused;
      }
    }
    try {
      token = (await readFile(args.tokenFile)).trim();
    } catch {
      stderr("error (missing-token-file): could not read --token-file");
      return EXIT.other;
    }
  } else {
    token = env.CAPTURE_TOKEN?.trim();
  }

  if (!token) {
    stderr("refused (missing-capture-token): --send requires --token-file <0600 path> or CAPTURE_TOKEN");
    return EXIT.refused;
  }

  const result = await sendCaptureBatch(
    compiled.requests,
    {
      graph: args.graph,
      token,
      serviceUrl: args.serviceUrl,
      apiUrl: args.apiUrl,
      ...(args.limit !== undefined ? { limit: args.limit } : {}),
    },
    { invalidLines: compiled.summary.invalidLines },
    options.deps,
  );
  stdout(JSON.stringify(result.report, null, 2));
  return result.exitCode;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runCaptureCli(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code;
    },
    (err) => {
      console.error(`error: ${err instanceof Error ? err.message : String(err)}`);
      process.exitCode = EXIT.other;
    },
  );
}
