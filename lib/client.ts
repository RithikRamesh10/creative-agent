// Browser helpers: API calls, reading the progress stream, local storage.
import type { Chat, TurnView } from "./types";

export const store = {
  get<T>(key: string, fallback: T): T {
    try {
      const raw = localStorage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : fallback;
    } catch {
      return fallback;
    }
  },
  set(key: string, value: unknown) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* private mode: history just isn't remembered */
    }
  },
};

export const authHeaders = () => {
  const { id, password } = store.get("auth", { id: "", password: "" });
  return { "x-login-id": id, "x-password": password };
};

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function api<T>(path: string, init: RequestInit = {}, chat?: Chat): Promise<T> {
  const headers = new Headers(init.headers);
  for (const [name, value] of Object.entries(authHeaders())) headers.set(name, value);
  if (chat) headers.set("x-chat-token", chat.token);
  const res = await fetch(path, { ...init, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error ?? "Something went wrong. Please retry.");
  return data as T;
}

export const post = <T>(path: string, body: unknown) =>
  api<T>(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

/** Follow a turn until it finishes or needs the user; reconnect if the line drops. */
export async function watch(id: string, chat: Chat, signal: AbortSignal, onView: (v: TurnView) => void) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await fetch(`/api/turn/${encodeURIComponent(id)}?chat=${encodeURIComponent(chat.id)}`, {
      headers: { ...authHeaders(), "x-chat-token": chat.token },
      signal,
    });
    if (!res.ok || !res.body) throw new ApiError(res.status, (await res.json().catch(() => ({}))).error ?? "Lost connection.");

    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = "";
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += value;
        const lines = buffer.split("\n");
        buffer = lines.pop()!; // keep the unfinished line
        for (const line of lines) {
          const data = JSON.parse(line);
          if (data.streamError) throw new ApiError(502, data.streamError);
          attempt = 0; // progress arrived, so reset the retry count
          onView(data); // each line is a full snapshot: replace, don't append
          if (data.stopped) return;
        }
      }
    } catch (error) {
      if (signal.aborted || error instanceof ApiError) throw error;
    }
    await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
  }
  throw new ApiError(502, "Lost connection. The task may still be running.");
}
