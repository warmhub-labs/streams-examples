/**
 * Runs the arms over the items and appends one row per item, per arm, per repeat to `results/rows.jsonl`.
 *
 *   tsx enrichment/src/run.ts --repeats 3 --arms local,source,kit
 *   tsx enrichment/src/run.ts --repeats 3 --arms cloudflare --from-cache
 *
 * The shared fetch's bytes are kept in `--cache` (default `enrichment/.cache`, ignored by git) so that
 * the Cloudflare arm can run later on exactly the bytes the local arm converted. No fetched page or converted
 * text is written to `results/`: only scores, sizes, reasons and hashes.
 */
import { createHash, randomUUID } from "node:crypto";
import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { type ArmName, type ArmResult, type CloudflareAccount, cloudflareArm, kitArm, localArm, sharedAddress, sourceArm } from "./arms.js";
import { type ByteAnswer, asText, isPdf, makeByteFetch } from "./fetch.js";
import { type Score, normalise, score, sizeOf } from "./score.js";

const HERE = fileURLToPath(new URL("..", import.meta.url));

export interface Item {
  readonly id: string;
  readonly modality: string;
  readonly locator: string;
  readonly title: string | null;
  readonly author: string | null;
  readonly passage: string | null;
}

export interface Row {
  readonly runId: string;
  readonly at: string;
  readonly repeat: number;
  readonly item: string;
  readonly modality: string;
  readonly arm: ArmName;
  readonly ok: boolean;
  /** Why there is no text, or why the text lacks the passage. */
  readonly reason: string | null;
  readonly note: string | null;
  readonly passage: boolean | null;
  readonly title: boolean | null;
  readonly author: boolean | null;
  readonly bytes: number;
  readonly chars: number;
  readonly tokensEstimate: number;
  readonly outputSha256: string | null;
  /** The shared fetch's bytes, for the arms that convert them. */
  readonly fetchedSha256: string | null;
  readonly ms: number;
}

const sha = (data: Uint8Array | string): string => createHash("sha256").update(data).digest("hex");

const SIGN_IN = /\b(log ?in|sign ?in|sign ?up)\b/i;
const PAYWALL = /\b(subscribe to (continue|read)|for (paid )?subscribers|subscriber[- ]only|paid subscribers|create a free account to continue)\b/i;

/**
 * One reason for a read that did not get the passage (BAR.md, "Block reasons"). A heuristic over what was
 * observed; the rows it gives for the X Article, the page built by JavaScript and the probe are checked by hand
 * in the README.
 */
export const reasonFor = (result: ArmResult, got: Score, passage: string | null, shared: ByteAnswer | undefined): string | null => {
  if (!result.ok) {
    if (/^answered-(401|403|429|451)$/.test(result.why)) return `refused:${result.why}`;
    return result.why;
  }
  if (got.passage !== false || passage === null) return null;
  const plain = normalise(result.text);
  const raw = shared?.ok === true && !isPdf(shared) ? asText(shared.bytes) : undefined;
  // The answer came from a sign-in page the request was sent on to.
  if (shared?.ok === true && /log-?in|sign-?in|onboarding/i.test(new URL(shared.address).pathname + new URL(shared.address).search)) return "sign-in";
  if (plain.length < 4000 && PAYWALL.test(result.text)) return "paywall";
  if (plain.length < 4000 && SIGN_IN.test(result.text)) return "sign-in";
  if (raw !== undefined && plain.length < 1500 && /<script/i.test(raw)) return "rendering";
  if (shared?.ok === true && isPdf(shared) && plain.length < 1000) return "format";
  // The words were in what was read, and the conversion lost them.
  if (raw !== undefined && normalise(raw).includes(normalise(passage))) return "converter";
  return "absent";
};

/**
 * The Cloudflare account, from a file of `API_TOKEN=` and `ACCOUNT_ID=` lines kept outside the repository
 * (default `~/.config/streams-enrichment/cloudflare.env`, or the file `ENRICHMENT_CLOUDFLARE_ENV` names), or from
 * `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` in the environment. Neither value is printed or stored.
 */
const loadAccount = async (): Promise<CloudflareAccount | undefined> => {
  const path = process.env["ENRICHMENT_CLOUDFLARE_ENV"] ?? join(homedir(), ".config", "streams-enrichment", "cloudflare.env");
  const vars: Record<string, string | undefined> = {};
  try {
    for (const line of (await readFile(path, "utf8")).split("\n")) {
      const m = /^\s*(?:export\s+)?([A-Z_]+)\s*=\s*"?([^"\n]*?)"?\s*$/.exec(line);
      if (m?.[1] !== undefined) vars[m[1]] = m[2];
    }
  } catch {
    // No file: the environment may hold them.
  }
  const token = vars["API_TOKEN"] ?? process.env["CLOUDFLARE_API_TOKEN"];
  const accountId = vars["ACCOUNT_ID"] ?? process.env["CLOUDFLARE_ACCOUNT_ID"];
  return token && accountId ? { token, accountId } : undefined;
};

const cached = async (dir: string, id: string): Promise<ByteAnswer | undefined> => {
  try {
    const meta = JSON.parse(await readFile(join(dir, `${id}.json`), "utf8")) as { ok: boolean; why?: string; address?: string; mediaType?: string; cut?: boolean };
    if (!meta.ok) return { ok: false, why: meta.why ?? "unreachable" };
    return { ok: true, address: meta.address ?? "", mediaType: meta.mediaType ?? "", cut: meta.cut ?? false, bytes: new Uint8Array(await readFile(join(dir, `${id}.bin`))) };
  } catch {
    return undefined;
  }
};

const keep = async (dir: string, id: string, answer: ByteAnswer): Promise<void> => {
  await mkdir(dir, { recursive: true });
  if (answer.ok) await writeFile(join(dir, `${id}.bin`), answer.bytes);
  const { bytes: _bytes, ...meta } = answer.ok ? answer : { ...answer, bytes: undefined };
  await writeFile(join(dir, `${id}.json`), JSON.stringify(meta));
};

const main = async (): Promise<void> => {
  const { values } = parseArgs({
    options: {
      repeats: { type: "string", default: "3" },
      first: { type: "string", default: "1" },
      arms: { type: "string", default: "local,source,kit" },
      only: { type: "string" },
      cache: { type: "string", default: join(HERE, ".cache") },
      "from-cache": { type: "boolean", default: false },
      out: { type: "string", default: join(HERE, "results", "rows.jsonl") }
    }
  });
  const arms = (values.arms ?? "").split(",") as Array<ArmName>;
  const fixtures = JSON.parse(await readFile(join(HERE, "fixtures.json"), "utf8")) as { items: Array<Item> };
  const only = values.only?.split(",");
  const items = fixtures.items.filter((i) => only === undefined || only.includes(i.id));
  const account = arms.includes("cloudflare") ? await loadAccount() : undefined;
  if (arms.includes("cloudflare")) console.error(account === undefined ? "cloudflare: no account; rows say not-run" : "cloudflare: account loaded");
  const fetchBytes = makeByteFetch();
  const runId = randomUUID();
  await mkdir(join(HERE, "results"), { recursive: true });
  const first = Number(values.first);
  for (let repeat = first; repeat < first + Number(values.repeats); repeat += 1) {
    const dir = join(values.cache ?? "", `r${repeat}`);
    for (const item of items) {
      const needsShared = arms.some((a) => a !== "source");
      let shared: ByteAnswer | undefined;
      if (needsShared) {
        shared = values["from-cache"] ? await cached(dir, item.id) : undefined;
        if (shared === undefined) {
          if (values["from-cache"]) console.error(`${item.id} r${repeat}: not in the cache; fetching`);
          shared = await fetchBytes(sharedAddress(item.locator), "text/html, application/xhtml+xml, application/pdf;q=0.9, */*;q=0.5");
          await keep(dir, item.id, shared);
        }
      }
      for (const arm of arms) {
        const started = Date.now();
        const work = join(dir, "work", item.id, arm);
        let result: ArmResult;
        try {
          result =
            arm === "source"
              ? await sourceArm(item.locator, fetchBytes, work)
              : arm === "local"
                ? await localArm(shared as ByteAnswer, work)
                : arm === "kit"
                  ? await kitArm(shared as ByteAnswer)
                  : await cloudflareArm(shared as ByteAnswer, account);
        } catch (err) {
          result = { ok: false, why: `crashed:${err instanceof Error ? err.message.split("\n")[0]?.slice(0, 120) : "unknown"}` };
        }
        // The output stays in the cache (ignored by git), so the rows can be scored again without running again.
        if (result.ok) {
          await mkdir(work, { recursive: true });
          await writeFile(join(work, "output.md"), result.text);
        }
        const got: Score = result.ok ? score(result.text, item) : { passage: item.passage === null ? null : false, title: null, author: null };
        const size = sizeOf(result.ok ? result.text : "");
        const row: Row = {
          runId,
          at: new Date().toISOString(),
          repeat,
          item: item.id,
          modality: item.modality,
          arm,
          ok: result.ok,
          reason: reasonFor(result, got, item.passage, arm === "source" ? undefined : shared),
          note: result.ok ? (result.note ?? null) : null,
          ...got,
          ...size,
          outputSha256: result.ok ? sha(result.text) : null,
          fetchedSha256: arm !== "source" && shared?.ok ? sha(shared.bytes) : null,
          ms: Date.now() - started
        };
        await appendFile(values.out ?? "", `${JSON.stringify(row)}\n`);
        console.error(`r${repeat} ${item.id} ${arm}: ${row.ok ? "ok" : "no"} passage=${row.passage} reason=${row.reason} ${row.bytes}B`);
      }
    }
  }
};

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
