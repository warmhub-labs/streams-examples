/**
 * The arms (BAR.md, "What each arm is"). Each takes an item and gives text, or a reason it has none.
 */
import { execFile } from "node:child_process";
import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { decodeEntities, htmlToText } from "@warmhub/streams-kit";
import { type ByteAnswer, type ByteFetch, asText, isPdf } from "./fetch.js";

const run = promisify(execFile);
const HERE = fileURLToPath(new URL("..", import.meta.url));
const MARKIT = join(HERE, "node_modules", ".bin", "markit");

export type ArmName = "cloudflare" | "local" | "source" | "kit";
export type ArmResult = { readonly ok: true; readonly text: string; readonly note?: string } | { readonly ok: false; readonly why: string };

/** A scratch file for a converter that reads from disk; removed by the runner's cache handling, never committed. */
const scratchFile = async (dir: string, name: string, bytes: Uint8Array): Promise<string> => {
  await mkdir(dir, { recursive: true });
  const path = join(dir, name);
  await writeFile(path, bytes);
  return path;
};

const markit = async (path: string): Promise<string> =>
  (await run(MARKIT, ["-q", "--no-images", path], { maxBuffer: 256 * 1024 * 1024, timeout: 120000 })).stdout;

/** `pdftotext`; when the PDF has under 100 characters a page, it is a scan and each page goes through `tesseract`. */
const pdfToText = async (path: string, dir: string): Promise<{ text: string; note?: string }> => {
  const text = (await run("pdftotext", ["-enc", "UTF-8", path, "-"], { maxBuffer: 256 * 1024 * 1024 })).stdout;
  const pages = Number(/Pages:\s+(\d+)/.exec((await run("pdfinfo", [path])).stdout)?.[1] ?? "1");
  if (text.replace(/\s/g, "").length >= 100 * pages) return { text };
  const pageDir = join(dir, "pages");
  await rm(pageDir, { recursive: true, force: true });
  await mkdir(pageDir, { recursive: true });
  await run("pdftoppm", ["-r", "200", "-gray", "-png", path, join(pageDir, "p")], { timeout: 600000 });
  const images = (await readdir(pageDir)).filter((f) => f.endsWith(".png")).sort();
  const read: Array<string> = [];
  for (const image of images) read.push((await run("tesseract", [join(pageDir, image), "-"], { maxBuffer: 64 * 1024 * 1024 })).stdout);
  await rm(pageDir, { recursive: true, force: true });
  return { text: read.join("\n"), note: `ocr:${images.length}-pages` };
};

/** The shared fetch's bytes, converted locally. */
export const localArm = async (answer: ByteAnswer, dir: string): Promise<ArmResult> => {
  if (!answer.ok) return answer;
  if (isPdf(answer)) {
    const { text, note } = await pdfToText(await scratchFile(dir, "doc.pdf", answer.bytes), dir);
    return note === undefined ? { ok: true, text } : { ok: true, text, note };
  }
  if (!/html|xml/.test(answer.mediaType)) return { ok: false, why: "format" };
  return { ok: true, text: await markit(await scratchFile(dir, "page.html", answer.bytes)) };
};

/** What the kit's `read_text` would store: its own `htmlToText`. It reads no PDF. */
export const kitArm = async (answer: ByteAnswer): Promise<ArmResult> => {
  if (!answer.ok) return answer;
  if (isPdf(answer) || !/html|xml/.test(answer.mediaType)) return { ok: false, why: "not-a-page" };
  return { ok: true, text: htmlToText(asText(answer.bytes)) };
};

export interface CloudflareAccount {
  readonly accountId: string;
  readonly token: string;
}

/** Workers AI Markdown conversion over REST, given the shared fetch's bytes. The token goes only to Cloudflare. */
export const cloudflareArm = async (answer: ByteAnswer, account: CloudflareAccount | undefined): Promise<ArmResult> => {
  if (account === undefined) return { ok: false, why: "not-run" };
  if (!answer.ok) return answer;
  const pdf = isPdf(answer);
  const form = new FormData();
  form.append("files", new Blob([answer.bytes], { type: pdf ? "application/pdf" : "text/html" }), pdf ? "doc.pdf" : "page.html");
  let response: Response;
  try {
    response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account.accountId}/ai/tomarkdown`, {
      method: "POST",
      headers: { authorization: `Bearer ${account.token}` },
      body: form,
      signal: AbortSignal.timeout(180000)
    });
  } catch {
    return { ok: false, why: "unreachable" };
  }
  if (!response.ok) return { ok: false, why: `cloudflare-${response.status}` };
  const body = (await response.json()) as { result?: Array<{ format?: string; data?: string; error?: string }> };
  const first = body.result?.[0];
  if (first === undefined || first.format === "error" || typeof first.data !== "string") return { ok: false, why: "cloudflare-error" };
  return { ok: true, text: first.data };
};

// The sources' own routes.

const jsonOf = (answer: ByteAnswer): unknown => {
  if (!answer.ok) return undefined;
  try {
    return JSON.parse(asText(answer.bytes)) as unknown;
  } catch {
    return undefined;
  }
};

const tagText = (xml: string, tag: string): Array<string> =>
  [...xml.matchAll(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, "g"))].map((m) => decodeEntities(m[1] ?? "").replace(/\s+/g, " ").trim());

const arxivRoute = async (id: string, fetchBytes: ByteFetch, dir: string): Promise<ArmResult> => {
  const api = await fetchBytes(`https://export.arxiv.org/api/query?id_list=${id}`, "application/atom+xml");
  if (!api.ok) return api;
  const entry = asText(api.bytes).split("<entry>")[1] ?? "";
  const head = [`# ${tagText(entry, "title")[0] ?? ""}`, tagText(entry, "name").join(", "), "", tagText(entry, "summary")[0] ?? ""].join("\n");
  const html = await fetchBytes(`https://arxiv.org/html/${id}`, "text/html");
  if (!html.ok) return { ok: true, text: head, note: `abstract-only:html-${html.why}` };
  return { ok: true, text: `${head}\n\n${await markit(await scratchFile(dir, "arxiv.html", html.bytes))}`, note: "abstract+html" };
};

const githubRoute = async (owner: string, repo: string, fetchBytes: ByteFetch): Promise<ArmResult> => {
  const meta = await fetchBytes(`https://api.github.com/repos/${owner}/${repo}`, "application/vnd.github+json");
  if (!meta.ok) return meta;
  const readme = await fetchBytes(`https://api.github.com/repos/${owner}/${repo}/readme`, "application/vnd.github.raw");
  if (!readme.ok) return readme;
  const m = jsonOf(meta) as { name?: string; owner?: { login?: string }; description?: string } | undefined;
  return { ok: true, text: `# ${m?.name ?? repo}\n${m?.owner?.login ?? owner}\n\n${m?.description ?? ""}\n\n${asText(readme.bytes)}` };
};

const substackRoute = async (url: URL, slug: string, fetchBytes: ByteFetch, dir: string): Promise<ArmResult> => {
  const post = await fetchBytes(`${url.origin}/api/v1/posts/${slug}`, "application/json");
  const body = jsonOf(post) as { title?: string; publishedBylines?: Array<{ name?: string }>; body_html?: string; audience?: string } | undefined;
  if (body?.body_html === undefined) return post.ok ? { ok: false, why: "no-route" } : post;
  const html = `<h1>${body.title ?? ""}</h1><p>${(body.publishedBylines ?? []).map((b) => b.name ?? "").join(", ")}</p>${body.body_html}`;
  return { ok: true, text: await markit(await scratchFile(dir, "post.html", new TextEncoder().encode(html))), note: `audience:${body.audience ?? "unknown"}` };
};

const xRoute = async (locator: string, fetchBytes: ByteFetch): Promise<ArmResult> => {
  const answer = await fetchBytes(`https://publish.x.com/oembed?omit_script=1&url=${encodeURIComponent(locator)}`, "application/json");
  if (!answer.ok) return answer;
  const body = jsonOf(answer) as { author_name?: string; html?: string } | undefined;
  return { ok: true, text: `${body?.author_name ?? ""}\n\n${body?.html ?? ""}`, note: "oembed" };
};

/** A page built in the browser from Markdown by a hash route (`#/name`), as docsify does: its own file is `/name.md`. */
const hashRoute = async (url: URL, fetchBytes: ByteFetch): Promise<ArmResult> => {
  const name = url.hash.replace(/^#\/?/, "").split("?")[0] ?? "";
  if (name === "") return { ok: false, why: "no-route" };
  const answer = await fetchBytes(`${url.origin}/${name}.md`, "text/markdown, text/plain");
  if (!answer.ok) return answer;
  return { ok: true, text: asText(answer.bytes) };
};

export const sourceArm = async (locator: string, fetchBytes: ByteFetch, dir: string): Promise<ArmResult> => {
  const url = new URL(locator);
  const host = url.hostname.replace(/^www\./, "");
  const arxiv = /^\/abs\/(.+)$/.exec(url.pathname);
  if (host === "arxiv.org" && arxiv?.[1] !== undefined) return arxivRoute(arxiv[1], fetchBytes, dir);
  const gh = /^\/([^/]+)\/([^/]+)\/?$/.exec(url.pathname);
  if (host === "github.com" && gh?.[1] !== undefined && gh[2] !== undefined) return githubRoute(gh[1], gh[2], fetchBytes);
  if (host === "x.com" || host === "twitter.com") return xRoute(locator, fetchBytes);
  if (url.hash.startsWith("#/")) return hashRoute(url, fetchBytes);
  const substack = /^\/p\/([^/]+)\/?$/.exec(url.pathname);
  if (substack?.[1] !== undefined) return substackRoute(url, substack[1], fetchBytes, dir);
  return { ok: false, why: "no-route" };
};

/** What the shared fetch requests for an item: an arXiv paper's PDF, otherwise the locator itself. */
export const sharedAddress = (locator: string): string => {
  const url = new URL(locator);
  const arxiv = /^\/abs\/(.+)$/.exec(url.pathname);
  return url.hostname === "arxiv.org" && arxiv?.[1] !== undefined ? `https://arxiv.org/pdf/${arxiv[1]}` : locator;
};
