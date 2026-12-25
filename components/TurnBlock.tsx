"use client";
import Markdown from "react-markdown";
import type { Answer, Media, Turn } from "@/lib/types";
import { InputForm } from "./InputForm";

type Props = {
  turn: Turn;
  busy: boolean;
  onAnswer: (inputId: string, a: Answer) => void;
  onEdit: (m: Media) => void;
  onRetry?: () => void;
  onCancel?: () => void;
};

/** One exchange: what the user asked, and everything the agent did about it. */
export function TurnBlock({ turn, busy, onAnswer, onEdit, onRetry, onCancel }: Props) {
  const v = turn.view;
  const working = !turn.error && (!v || !v.stopped);
  return (
    <section className="turn">
      <div className="user">
        <p>{turn.prompt}</p>
        {turn.attachments.map((url) => (
          <a key={url} href={url} target="_blank" rel="noreferrer">Attachment</a>
        ))}
      </div>

      {v?.text && <div className="reply"><Markdown>{v.text}</Markdown></div>}

      {v?.tasks.filter((t) => t.status !== "completed").map((t) => (
        <div key={t.id} className={`card task ${t.status}`}>
          {(t.status === "queued" || t.status === "in_progress") && <span className="spinner" />}
          <div>
            <strong>{t.name}</strong>
            <div className="muted">{t.detail ?? t.status.replace("_", " ")}</div>
          </div>
        </div>
      ))}

      {v && v.media.length > 0 && (
        <div className="grid">
          {v.media.map((m) => (
            <figure key={m.id} className="card">
              {m.mime.startsWith("image/") ? <img src={m.url} alt={`Result for: ${turn.prompt}`} />
                : m.mime.startsWith("video/") ? <video src={m.url} controls playsInline />
                : m.mime.startsWith("audio/") ? <audio src={m.url} controls />
                : <p className="muted">{m.type} file</p>}
              <figcaption className="row">
                <a href={m.url} target="_blank" rel="noreferrer">Open</a>
                <button onClick={() => onEdit(m)}>Edit this</button>
              </figcaption>
            </figure>
          ))}
        </div>
      )}

      {v?.inputs.map((i) => (
        <InputForm key={i.id} request={i} busy={busy} onAnswer={(a) => onAnswer(i.id, a)} />
      ))}

      {onCancel && v && v.inputs.length > 0 && (
        <button disabled={busy} onClick={onCancel}>Cancel this request</button>
      )}

      {working && <p className="muted status" role="status"><span className="spinner" /> Working on it…</p>}
      {(turn.error || v?.error) && (
        <div className="card error" role="alert">
          <span>{turn.error ?? v?.error}</span>
          {onRetry && <button onClick={onRetry}>Retry</button>}
        </div>
      )}
      {v?.status === "cancelled" && <p className="muted">Stopped.</p>}
    </section>
  );
}
