/**
 * One model call on one of three routes, with the same answer shape whichever route served it. Nothing here chooses
 * what to ask; `run.ts` does. A call that fails comes back as a reason, never as a throw, so every attempt is a row.
 *
 * No key is printed, logged or put in a row. The OpenRouter key and the Cloudflare account are read from files named
 * by the environment, or from their usual place; the Anthropic route uses the sign-in the SDK finds.
 */
import Anthropic from "@anthropic-ai/sdk";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { cloudflareAccountFrom, parseEnvFile, type CloudflareAccount } from "@warmhub/streams-kit";
import { priceOf } from "../../summarizing-trial/src/trial.js";
import { MOST_TOKENS, WORKERS_AI_PRICES, type Target } from "./plan.js";

const ANTHROPIC_API = "https://api.anthropic.com";
const OPENROUTER_API = "https://openrouter.ai/api/v1";
const CLOUDFLARE_API = "https://api.cloudflare.com/client/v4";
/** Ten minutes: a grader thinking hard about a long paper is the slowest call there is. */
const TIMEOUT_MS = 600_000;

export interface Question {
  readonly system: string;
  readonly paper: string;
  readonly ask: string;
  /** Ask for an answer in this JSON Schema. */
  readonly schema?: Record<string, unknown>;
  /** The paper will be sent again soon with another ask, so hold it where the route lets a caller say so. */
  readonly holdPaper?: boolean;
}

export interface Reply {
  readonly ok: boolean;
  readonly reason: string | null;
  readonly text: string;
  readonly modelReturned: string | null;
  readonly providerReturned: string | null;
  readonly finishReason: string | null;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly reasoningTokens: number | null;
  readonly cacheReadTokens: number;
  readonly cacheWriteTokens: number;
  readonly seconds: number;
  readonly usd: number;
  /** `response`: the route gave the cost. `price-list`: tokens times a published price. `unknown`: neither could be had. */
  readonly usdSource: "response" | "price-list" | "unknown";
}

const failed = (reason: string, started: number): Reply => ({
  ok: false, reason, text: "", modelReturned: null, providerReturned: null, finishReason: null, inputTokens: 0, outputTokens: 0,
  reasoningTokens: null, cacheReadTokens: 0, cacheWriteTokens: 0, seconds: (Date.now() - started) / 1000, usd: 0, usdSource: "unknown"
});

const envFile = async (variable: string, usual: string): Promise<Record<string, string>> =>
  parseEnvFile(await readFile(process.env[variable] ?? join(homedir(), ".config", "streams-enrichment", usual), "utf8"));

let openRouterKey: Promise<string> | undefined;
const keyOfOpenRouter = (): Promise<string> =>
  (openRouterKey ??= envFile("SUMMARIZING_ROUTES_OPENROUTER_ENV", "openrouter.env").then((values) => {
    const key = values.OPENROUTER_API_KEY?.trim();
    if (!key) throw new Error("no OPENROUTER_API_KEY line in the OpenRouter file");
    return key;
  }));

let cloudflare: Promise<CloudflareAccount> | undefined;
export const cloudflareAccount = (): Promise<CloudflareAccount> =>
  (cloudflare ??= envFile("SUMMARIZING_ROUTES_CLOUDFLARE_ENV", "cloudflare.env").then((values) => {
    const account = cloudflareAccountFrom(values, "file");
    if (!account) throw new Error("the Cloudflare file does not hold an account id and a token");
    return account;
  }));

let anthropic: Anthropic | undefined;
// No retry inside the SDK: an attempt that fails is a row, and the step makes the next attempt.
const anthropicClient = (): Anthropic => (anthropic ??= new Anthropic({ baseURL: ANTHROPIC_API, maxRetries: 0 }));

const viaAnthropic = async (target: Target, question: Question, started: number): Promise<Reply> => {
  try {
    const message = await anthropicClient()
      .messages.stream({
        model: target.model,
        max_tokens: question.schema ? 64_000 : MOST_TOKENS,
        system: question.system,
        ...(question.schema ? { thinking: { type: "adaptive" as const } } : {}),
        ...(target.effort || question.schema
          ? { output_config: { ...(target.effort ? { effort: target.effort } : {}), ...(question.schema ? { format: { type: "json_schema" as const, schema: question.schema } } : {}) } }
          : {}),
        messages: [{
          role: "user",
          content: [
            { type: "text", text: `<paper>\n${question.paper}\n</paper>`, ...(question.holdPaper ? { cache_control: { type: "ephemeral" as const, ttl: "1h" as const } } : {}) },
            { type: "text", text: question.ask }
          ]
        }]
      })
      .finalMessage();
    const text = message.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("").trim();
    const usage = {
      inputTokens: message.usage.input_tokens, outputTokens: message.usage.output_tokens,
      cacheWriteTokens: message.usage.cache_creation_input_tokens ?? 0, cacheReadTokens: message.usage.cache_read_input_tokens ?? 0
    };
    const ok = message.stop_reason === "end_turn" && text.length > 0;
    return {
      ok, reason: ok ? null : `stopped: ${message.stop_reason ?? "unknown"}`, text, modelReturned: message.model, providerReturned: "anthropic",
      finishReason: message.stop_reason, ...usage, reasoningTokens: message.usage.output_tokens_details?.thinking_tokens ?? null,
      seconds: (Date.now() - started) / 1000, usd: priceOf(target.model, usage).usd, usdSource: "price-list"
    };
  } catch (error) {
    return failed(error instanceof Anthropic.APIError ? `api ${error.status ?? "no-status"} ${error.name}` : error instanceof Error ? error.name : "unknown", started);
  }
};

/** The shape both OpenAI-style routes answer in, as far as this trial reads it. */
interface ChatBody {
  readonly model?: string;
  readonly provider?: string;
  readonly error?: { readonly code?: number | string; readonly message?: string; readonly metadata?: { readonly error_type?: string } };
  readonly choices?: ReadonlyArray<{
    readonly finish_reason?: string | null;
    readonly error?: { readonly code?: number | string };
    readonly message?: { readonly content?: string | null };
  }>;
  readonly usage?: {
    readonly prompt_tokens?: number;
    readonly completion_tokens?: number;
    readonly cost?: number;
    readonly prompt_tokens_details?: { readonly cached_tokens?: number; readonly cache_write_tokens?: number };
    readonly completion_tokens_details?: { readonly reasoning_tokens?: number };
  };
}

/** A host's name as a slug, so that "Google AI Studio" and `google-ai-studio` compare equal. */
export const hostSlug = (name: string): string => name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const post = async (url: string, token: string, body: unknown): Promise<{ status: number; body: ChatBody | null }> => {
  const response = await fetch(url, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(body),
    redirect: "error",
    signal: AbortSignal.timeout(TIMEOUT_MS)
  });
  const text = await response.text();
  try {
    return { status: response.status, body: JSON.parse(text) as ChatBody };
  } catch {
    return { status: response.status, body: null };
  }
};

const chatReply = (target: Target, status: number, body: ChatBody | null, started: number, usdOf: (inTokens: number, outTokens: number, given: number | undefined) => Pick<Reply, "usd" | "usdSource">): Reply => {
  if (body === null) return failed(`http ${status}, not JSON`, started);
  // An error can come with a 200: in the body, or on the one choice.
  const code = body.error?.code ?? body.choices?.[0]?.error?.code;
  if (status !== 200 || code !== undefined) return failed(`http ${status} ${String(code ?? "")} ${body.error?.metadata?.error_type ?? ""} ${String((body.error as { message?: unknown } | undefined)?.message ?? "").slice(0, 160)}`.replace(/\s+/g, " ").trim(), started);
  const choice = body.choices?.[0];
  const text = (choice?.message?.content ?? "").trim();
  const inputTokens = body.usage?.prompt_tokens ?? 0;
  const outputTokens = body.usage?.completion_tokens ?? 0;
  const provider = body.provider !== undefined ? hostSlug(body.provider) : null;
  const elsewhere = target.provider !== undefined && provider !== target.provider;
  const ok = choice?.finish_reason === "stop" && text.length > 0 && !elsewhere;
  return {
    ok, reason: ok ? null : elsewhere ? `served by another host: ${provider ?? "not named"}` : `finished: ${choice?.finish_reason ?? "unknown"}`,
    text, modelReturned: body.model ?? null, providerReturned: provider, finishReason: choice?.finish_reason ?? null, inputTokens, outputTokens,
    reasoningTokens: body.usage?.completion_tokens_details?.reasoning_tokens ?? null,
    cacheReadTokens: body.usage?.prompt_tokens_details?.cached_tokens ?? 0, cacheWriteTokens: body.usage?.prompt_tokens_details?.cache_write_tokens ?? 0,
    seconds: (Date.now() - started) / 1000, ...usdOf(inputTokens, outputTokens, body.usage?.cost)
  };
};

const viaOpenRouter = async (target: Target, question: Question, started: number): Promise<Reply> => {
  try {
    const holds = question.holdPaper === true && target.model.startsWith("anthropic/");
    const { status, body } = await post(`${OPENROUTER_API}/chat/completions`, await keyOfOpenRouter(), {
      model: target.model,
      max_tokens: question.schema ? 64_000 : MOST_TOKENS,
      messages: [
        { role: "system", content: question.system },
        { role: "user", content: [
          { type: "text", text: `<paper>\n${question.paper}\n</paper>`, ...(holds ? { cache_control: { type: "ephemeral" } } : {}) },
          { type: "text", text: question.ask }
        ] }
      ],
      // One host, and no other: a model served by a cheaper or cut-down host would be a different arm.
      ...(target.provider ? { provider: { only: [target.provider], allow_fallbacks: false, ...(question.schema ? { require_parameters: true } : {}) } } : {}),
      ...(target.effort ? { reasoning: { effort: target.effort } } : {}),
      ...(question.schema ? { response_format: { type: "json_schema", json_schema: { name: "answer", strict: true, schema: question.schema } } } : {})
    });
    return chatReply(target, status, body, started, (_in, _out, given) => (given !== undefined ? { usd: given, usdSource: "response" } : { usd: 0, usdSource: "unknown" }));
  } catch (error) {
    return failed(error instanceof Error ? error.name : "unknown", started);
  }
};

const viaWorkersAi = async (target: Target, question: Question, started: number): Promise<Reply> => {
  try {
    const account = await cloudflareAccount();
    const { status, body } = await post(`${CLOUDFLARE_API}/accounts/${account.accountId}/ai/v1/chat/completions`, account.token, {
      model: target.model,
      max_tokens: MOST_TOKENS,
      messages: [
        { role: "system", content: question.system },
        { role: "user", content: `<paper>\n${question.paper}\n</paper>\n\n${question.ask}` }
      ]
    });
    const card = WORKERS_AI_PRICES[target.model];
    return chatReply(target, status, body, started, (inTokens, outTokens) =>
      card && inTokens + outTokens > 0 ? { usd: (inTokens * card.input + outTokens * card.output) / 1_000_000, usdSource: "price-list" } : { usd: 0, usdSource: "unknown" });
  } catch (error) {
    return failed(error instanceof Error ? error.name : "unknown", started);
  }
};

export const call = (target: Target, question: Question): Promise<Reply> => {
  const started = Date.now();
  return target.route === "anthropic" ? viaAnthropic(target, question, started) : target.route === "openrouter" ? viaOpenRouter(target, question, started) : viaWorkersAi(target, question, started);
};

/** What OpenRouter says of the key: its limit and what is left. Numbers only. */
export const openRouterKeyState = async (): Promise<{ limit: number | null; remaining: number | null; usage: number | null }> => {
  const response = await fetch(`${OPENROUTER_API}/key`, { headers: { authorization: `Bearer ${await keyOfOpenRouter()}` }, redirect: "error", signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`the key endpoint answered ${response.status}`);
  const data = ((await response.json()) as { data?: { limit?: number | null; limit_remaining?: number | null; usage?: number | null } }).data ?? {};
  return { limit: data.limit ?? null, remaining: data.limit_remaining ?? null, usage: data.usage ?? null };
};
