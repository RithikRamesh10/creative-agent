"use client";
import { useEffect, useRef, useState } from "react";
import { TurnBlock } from "@/components/TurnBlock";
import { api, ApiError, post, store, watch } from "@/lib/client";
import { IMAGE_MODELS } from "@/lib/models";
import type { Answer, Chat, Media, Turn, TurnView } from "@/lib/types";

type Attachment = { label: string; url?: string; mime?: string; artifactId?: string };
type Request = { prompt: string; attachments: Attachment[]; key: string; confirm: boolean; model?: string };

const EXAMPLES = [
  "A product photo of a blue ceramic mug on a wooden table, morning light",
  "A watercolor painting of a lighthouse at sunset",
  "Help me make a poster for a college tech fest",
];

const guessMime = (url: string) => {
  const ext = new URL(url).pathname.split(".").pop()?.toLowerCase() ?? "";
  if (["png", "jpg", "jpeg", "webp", "gif"].includes(ext)) return `image/${ext === "jpg" ? "jpeg" : ext}`;
  if (["mp4", "webm", "mov"].includes(ext)) return `video/${ext}`; // rejected by the server
  return "";
};

export default function Page() {
  const [chats, setChats] = useState<Chat[]>([]);
  const [chat, setChat] = useState<Chat>();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState("");
  const [files, setFiles] = useState<Attachment[]>([]);
  const [confirm, setConfirm] = useState(true);
  const [model, setModel] = useState(IMAGE_MODELS[0].id);
  const [busy, setBusy] = useState(false); // a request of ours is in flight
  const [uploading, setUploading] = useState(false);
  const [notice, setNotice] = useState("");
  const [cost, setCost] = useState<number | null>(null);
  const [locked, setLocked] = useState(false);
  const [menu, setMenu] = useState(false);
  const watcher = useRef<AbortController>(null);
  const requests = useRef(new Map<string, Request>()); // kept for safe retries
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setChats(store.get<Chat[]>("chats", []));
    if (!store.get("auth", null)) setLocked(true);
  }, []);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" }); // braces: an effect must not return a value
  }, [turns]);

  const last = turns.at(-1);
  const running = busy || Boolean(last?.view && !last.view.stopped && !last.error);
  const waiting = Boolean(last?.view?.inputs.length);

  const patch = (key: string, change: Partial<Turn>) =>
    setTurns((all) => all.map((t) => (t.key === key ? { ...t, ...change } : t)));

  const report = (error: unknown) => {
    if (error instanceof ApiError && error.status === 401) setLocked(true);
    return error instanceof Error ? error.message : "Something went wrong.";
  };

  function newController() {
    watcher.current?.abort();
    return (watcher.current = new AbortController());
  }

  async function follow(key: string, view: TurnView, owner: Chat, signal: AbortSignal) {
    patch(key, { view, error: undefined });
    if (!view.stopped) await watch(view.id, owner, signal, (v) => patch(key, { view: v }));
    // Refresh the running cost. It's optional, so a failure here is ignored.
    api<{ cost: number | null }>(`/api/history?only=cost&chat=${encodeURIComponent(owner.id)}`, { signal }, owner)
      .then((d) => setCost(d.cost))
      .catch(() => {});
  }

  async function run(request: Request, owner = chat) {
    const { signal } = newController();
    setBusy(true);
    setNotice("");
    try {
      const res = await post<{ view: TurnView; chat: { id: string; token: string } }>("/api/send", {
        prompt: request.prompt,
        attachments: request.attachments.filter((a) => a.url),
        artifactIds: request.attachments.flatMap((a) => (a.artifactId ? [a.artifactId] : [])),
        chat: owner,
        key: request.key,
        confirm: request.confirm,
        model: request.model,
      });
      const saved: Chat = owner ?? { ...res.chat, title: request.prompt.slice(0, 60) };
      // Save before anything else, so a refresh mid-task doesn't lose the chat.
      const list = [saved, ...store.get<Chat[]>("chats", []).filter((c) => c.id !== saved.id)];
      store.set("chats", list);
      setChats(list);
      if (signal.aborted) return; // user switched chats meanwhile
      setChat(saved);
      await follow(request.key, res.view, saved, signal);
    } catch (error) {
      if (signal.aborted) return;
      const message = report(error);
      if (error instanceof ApiError && error.status === 401) {
        // Nothing was sent: put the request back in the box instead of leaving a failed turn.
        setTurns((all) => all.filter((t) => t.key !== request.key));
        setText(request.prompt);
        setFiles(request.attachments);
      } else patch(request.key, { error: message });
    } finally {
      if (watcher.current?.signal === signal) setBusy(false);
    }
  }

  function send() {
    if (!text.trim() || running || waiting || uploading) return;
    const request: Request = { prompt: text.trim(), attachments: files, key: crypto.randomUUID(), confirm, model };
    requests.current.set(request.key, request);
    setTurns((all) => [...all, { key: request.key, prompt: request.prompt, attachments: files.flatMap((f) => f.url ?? []) }]);
    setText("");
    setFiles([]);
    run(request);
  }

  async function answer(turn: Turn, inputId: string, value: Answer) {
    if (!chat || !turn.view) return;
    const { signal } = newController();
    setBusy(true);
    try {
      const res = await post<{ view: TurnView }>(`/api/turn/${encodeURIComponent(turn.view.id)}/answer`, {
        chat, inputId, answer: value,
        // Derived from the content, so re-sending the same answer is harmless.
        key: `${inputId}:${JSON.stringify(value)}`.replace(/[\r\n]/g, " ").slice(0, 200),
      });
      await follow(turn.key, res.view, chat, signal);
    } catch (error) {
      if (!signal.aborted) patch(turn.key, { error: report(error) });
    } finally {
      if (watcher.current?.signal === signal) setBusy(false);
    }
  }

  async function open(target: Chat) {
    const { signal } = newController();
    setChat(target); setTurns([]); setCost(null); setFiles([]); setMenu(false); setNotice("Loading chat…");
    setBusy(true);
    try {
      const data = await api<{ turns: Turn[]; cost: number | null }>(
        `/api/history?chat=${encodeURIComponent(target.id)}`, { signal }, target);
      setTurns(data.turns);
      setCost(data.cost);
      setNotice("");
      const running = data.turns.at(-1);
      if (running?.view && !running.view.stopped) await follow(running.key, running.view, target, signal);
    } catch (error) {
      if (!signal.aborted) setNotice(report(error));
    } finally {
      if (watcher.current?.signal === signal) setBusy(false);
    }
  }

  function newChat() {
    watcher.current?.abort();
    setChat(undefined); setTurns([]); setFiles([]); setCost(null); setNotice(""); setBusy(false); setMenu(false);
  }

  async function stop() {
    if (!chat || !last?.view) return;
    try {
      const res = await post<{ view: TurnView }>(`/api/turn/${encodeURIComponent(last.view.id)}/cancel`, { chat });
      patch(last.key, { view: res.view });
    } catch (error) {
      setNotice(report(error));
    }
  }

  async function upload(file?: File) {
    if (!file) return;
    setUploading(true);
    setNotice("");
    try {
      const body = new FormData();
      body.set("file", file);
      const res = await api<{ url: string; mime: string; name: string }>("/api/upload", { method: "POST", body });
      setFiles((f) => [...f, { label: res.name, url: res.url, mime: res.mime }]);
    } catch (error) {
      setNotice(report(error));
    } finally {
      setUploading(false);
    }
  }

  function addLink() {
    const url = window.prompt("Paste an image link (https://…)")?.trim();
    if (!url) return;
    if (!url.startsWith("https://") || !URL.canParse(url)) return setNotice("Links must start with https://");
    if (/\.(ico|svg|gif|bmp|tiff?|mp4|webm|mov)($|\?)/i.test(url)) return setNotice("Use a JPG, PNG or WebP image.");
    setFiles((f) => [...f, { label: url.slice(0, 40), url, mime: guessMime(url) }]);
  }

  async function login(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    store.set("auth", { id: String(form.get("id")), password: String(form.get("password")) });
    try {
      await api("/api/login", { method: "POST" });
      setLocked(false);
      setNotice("");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Couldn't log in.");
    }
  }

  if (locked)
    return (
      <form className="gate card" onSubmit={login}>
        <h1>Log in</h1>
        <p className="muted">This demo uses paid generation, so it needs a login.</p>
        <input name="id" type="text" aria-label="Login ID" placeholder="Login ID" autoFocus required />
        <input name="password" type="password" aria-label="Password" placeholder="Password" required />
        {notice && <p className="muted" role="alert">{notice}</p>}
        <button className="primary">Log in</button>
      </form>
    );

  return (
    <div className="app">
      <aside className={menu ? "open" : ""}>
        <button className="primary" onClick={newChat}>New chat</button>
        <nav>
          {chats.map((c) => (
            <button key={c.id} aria-current={c.id === chat?.id} onClick={() => open(c)}>{c.title}</button>
          ))}
        </nav>
      </aside>

      <main>
        <header>
          <button className="menu" onClick={() => setMenu(!menu)}>Chats</button>
          <strong>Creative Agent</strong>
          {cost !== null && <span className="muted">This chat: ${cost.toFixed(3)}</span>}
        </header>

        <div className="thread">
          {turns.length === 0 && (
            <div className="empty">
              <h1>What would you like to create?</h1>
              <p className="muted">Describe an image. You can attach your own to edit.</p>
              {EXAMPLES.map((e) => <button key={e} onClick={() => setText(e)}>{e}</button>)}
            </div>
          )}
          {turns.map((t) => (
            <TurnBlock key={t.key} turn={t} busy={busy}
              onAnswer={(id, a) => answer(t, id, a)}
              onEdit={(m: Media) => setFiles((f) => [...f, { label: `Previous ${m.type}`, artifactId: m.id }])}
              onCancel={t === last ? stop : undefined}
              onRetry={t === last && !running && (t.error || t.view?.status === "failed") ? () => {
                if (!t.error) {
                  // The task itself failed: start a new one with the same request.
                  const old = requests.current.get(t.key);
                  const again: Request = {
                    prompt: t.prompt,
                    attachments: old?.attachments ?? t.attachments.map((url) => ({ label: url, url, mime: guessMime(url) })),
                    confirm,
                    model,
                    key: crypto.randomUUID(),
                  };
                  requests.current.set(again.key, again);
                  setTurns((all) => [...all, { key: again.key, prompt: again.prompt, attachments: t.attachments }]);
                  run(again);
                  return;
                }
                const request = requests.current.get(t.key);
                patch(t.key, { error: undefined });
                // Not yet accepted: resend with the same key. Accepted: reload the chat.
                if (!t.view && request) run(request);
                else if (chat) open(chat);
              } : undefined} />
          ))}
          <div ref={end} />
        </div>

        <footer>
          {notice && <p className="muted" role="status">{notice}</p>}
          {files.length > 0 && (
            <div className="row">
              {files.map((f, i) => (
                <button key={i} onClick={() => setFiles(files.filter((_, n) => n !== i))} title="Remove">
                  {f.label} ✕
                </button>
              ))}
            </div>
          )}
          <textarea value={text} rows={2} maxLength={4000} aria-label="Your request"
            placeholder={waiting ? "Answer the question above first" : "Describe what you want…"}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); }
            }} />
          <div className="row between">
            <div className="row">
              <label className="button">
                {uploading ? "Uploading…" : "Upload"}
                <input type="file" accept="image/jpeg,image/png,image/webp" hidden disabled={uploading}
                  onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ""; }} />
              </label>
              <button onClick={addLink}>Add link</button>
              <select aria-label="Model for new images" value={model} onChange={(e) => setModel(e.target.value)}>
                {IMAGE_MODELS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
              </select>
              <label className="check">
                <input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} />
                Ask before generating
              </label>
            </div>
            {running && last?.view && !last.view.stopped
              ? <button onClick={stop}>Stop</button>
              : <button className="primary" onClick={send} disabled={!text.trim() || running || waiting || uploading}>Send</button>}
          </div>
        </footer>
      </main>
    </div>
  );
}
