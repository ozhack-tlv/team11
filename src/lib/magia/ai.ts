import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import KB from "./kb.json";

// Server side of the AI in "מגיע לי".
// The API key lives only in process.env (ANTHROPIC_API_KEY); the browser never sees it.
// Each route builds its own prompt from structured fields, so the server can't be
// used as a free general-purpose chat.

export const MODEL = "claude-opus-5-5";
export const isAiConfigured = Boolean(process.env.ANTHROPIC_API_KEY);

let client: Anthropic | null = null;
export function ai(): Anthropic {
  client ??= new Anthropic();
  return client;
}

// --- input helpers -------------------------------------------------------

export const str = (v: unknown, max: number): string =>
  typeof v === "string" ? v.trim().slice(0, max) : "";

export const num = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) ? v : null;

// --- rate limit: per IP, in memory (per server instance; good enough for a demo) ---

const WINDOW_MS = 10 * 60 * 1000;
const MAX_PER_WINDOW = 30;
const hits = new Map<string, number[]>();

export function rateLimited(req: Request): boolean {
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "local";
  const now = Date.now();
  const list = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  if (list.length >= MAX_PER_WINDOW) {
    hits.set(ip, list);
    return true;
  }
  list.push(now);
  hits.set(ip, list);
  if (hits.size > 5000) hits.clear();
  return false;
}

export function errorResponse(status: number, code: string): Response {
  return Response.json({ error: code }, { status });
}

// Guard shared by every route: key configured, not rate limited, valid JSON body.
export async function readBody(req: Request): Promise<Record<string, unknown> | Response> {
  if (!isAiConfigured) return errorResponse(503, "not_configured");
  if (rateLimited(req)) return errorResponse(429, "rate_limited");
  try {
    const body = await req.json();
    if (body && typeof body === "object") return body as Record<string, unknown>;
  } catch {}
  return errorResponse(400, "bad_request");
}

// --- streaming plain text back to the page ---------------------------------

export function streamText(params: { prompt: string; maxTokens: number }): Response {
  const stream = ai().beta.messages.stream({
    model: MODEL,
    max_tokens: params.maxTokens,
    output_config: { effort: "low" },
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    messages: [{ role: "user", content: params.prompt }],
  });
  const enc = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        for await (const event of stream) {
          if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
            controller.enqueue(enc.encode(event.delta.text));
          }
        }
        controller.close();
      } catch (e) {
        console.error("magia-li ai stream failed:", e instanceof Error ? e.message : e);
        controller.error(e);
      }
    },
    cancel() {
      stream.abort();
    },
  });
  return new Response(body, {
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
  });
}

// --- the knowledge base (same as the page, extracted by scripts/extract-kb.mjs) ---

export const KB_TEXT = (KB as { t: string; a: string; law: string }[])
  .map((e) => `- ${e.t}: ${e.a} (${e.law})`)
  .join("\n");
