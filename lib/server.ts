// Server-only helpers. The fal key never reaches the browser.
import { createHmac, timingSafeEqual } from "node:crypto";
import { createFalClient, AgentRequestError } from "@fal-ai/client";

export const fal = createFalClient({ credentials: () => process.env.FAL_KEY });
export const agent = fal.agent;

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const same = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

/** One shared demo login, so strangers can't spend our credit on a public link. */
export function requireLogin(req: Request) {
  const id = process.env.APP_LOGIN_ID;
  const password = process.env.APP_PASSWORD;
  if (!id || !password) {
    if (process.env.NODE_ENV === "production") throw new HttpError(500, "Login is not set up on the server.");
    return;
  }
  const idOk = same(req.headers.get("x-login-id") ?? "", id);
  const passwordOk = same(req.headers.get("x-password") ?? "", password);
  if (!idOk || !passwordOk) throw new HttpError(401, "Wrong login ID or password.");
}

/**
 * There is no login or database, and every chat lives in one fal account.
 * So the server signs each conversation ID; only a browser holding the
 * signature can read or continue that chat.
 */
export function signChat(conversationId: string) {
  const secret = process.env.SESSION_SECRET || process.env.FAL_KEY;
  if (!secret) throw new HttpError(500, "FAL_KEY is not set on the server.");
  return createHmac("sha256", secret).update(conversationId).digest("hex");
}

export function requireChat(conversationId: unknown, token: unknown): string {
  if (typeof conversationId !== "string" || typeof token !== "string" || !same(token, signChat(conversationId)))
    throw new HttpError(403, "You don't have access to this chat.");
  return conversationId;
}

/** Fetch a response and check that it belongs to a chat this browser owns. */
export async function ownedResponse(responseId: string, conversationId: unknown, token: unknown) {
  const chat = requireChat(conversationId, token);
  const response = await agent.responses.retrieve(responseId);
  if (response.fal.conversation_id !== chat) throw new HttpError(403, "You don't have access to this task.");
  return response;
}

// Best-effort cap per visitor. In memory, so it resets when the server restarts.
const hits = new Map<string, number[]>();
export function rateLimit(req: Request, bucket: string, max = 30, windowMs = 60 * 60 * 1000) {
  const ip = `${bucket}:${req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local"}`;
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= max) throw new HttpError(429, "Hourly limit reached. Please try again later.");
  hits.set(ip, [...recent, now]);
}

/** Turn any failure into a message a first-time user can act on. */
export function friendly(error: unknown): { status: number; message: string } {
  if (error instanceof HttpError) return { status: error.status, message: error.message };
  console.error(error);
  const e = error as { status?: number; cause?: { status?: number } };
  const status = e?.cause?.status ?? (error instanceof AgentRequestError ? error.status : e?.status);
  if (status === 401 || status === 403)
    return { status: 502, message: "fal refused the request. The key may not allow this model or Agent access." };
  if (status === 402) return { status: 502, message: "The fal account is out of credit." };
  if (status === 429) return { status: 429, message: "fal is rate limiting us. Wait a moment and retry." };
  return { status: 502, message: "Couldn't reach the creative agent. Please retry." };
}

export const failure = (error: unknown) => {
  const { status, message } = friendly(error);
  return Response.json({ error: message }, { status });
};
