"use client";
import { useState } from "react";
import type { Answer, InputRequest } from "@/lib/types";

type Props = { request: InputRequest; busy: boolean; onAnswer: (a: Answer) => void };

/** The agent's questions and approvals, as plain form controls. */
export function InputForm({ request, busy, onAnswer }: Props) {
  const [picked, setPicked] = useState<Record<string, string[]>>({});
  const [typed, setTyped] = useState<Record<string, string>>({});

  if (request.kind === "approval") {
    return (
      <div className="card ask">
        <p>{request.prompt}</p>
        {request.detail && <p className="muted">{request.detail}</p>}
        <div className="row">
          {request.choices.map((c) => (
            <button key={c} disabled={busy} className={c === "approve" ? "primary" : ""}
              onClick={() => onAnswer({ kind: "approval", decision: c })}>
              {c === "approve" ? "Approve and generate" : "Don't run this"}
            </button>
          ))}
        </div>
      </div>
    );
  }

  const answers = request.questions.map((q) => {
    const text = typed[q.id]?.trim();
    return { question_id: q.id, selected_option_ids: picked[q.id] ?? [], ...(text && { text }) };
  });
  const complete = answers.every((a) => a.selected_option_ids.length > 0 || a.text);

  const toggle = (qid: string, oid: string, multiple: boolean) =>
    setPicked((p) => {
      const now = p[qid] ?? [];
      const next = now.includes(oid) ? now.filter((x) => x !== oid) : multiple ? [...now, oid] : [oid];
      return { ...p, [qid]: next };
    });

  return (
    <form className="card ask" onSubmit={(e) => { e.preventDefault(); onAnswer({ kind: "answers", answers }); }}>
      <p>{request.prompt}</p>
      {request.questions.map((q) => (
        <fieldset key={q.id}>
          <legend>{q.text}</legend>
          <div className="row">
            {q.options.map((o) => (
              <button type="button" key={o.id} title={o.description}
                aria-pressed={picked[q.id]?.includes(o.id) ?? false}
                onClick={() => toggle(q.id, o.id, q.multiple)}>
                {o.label}
              </button>
            ))}
          </div>
          {q.allowText && (
            <input aria-label={q.text} placeholder="Or type your answer" maxLength={2000}
              value={typed[q.id] ?? ""} onChange={(e) => setTyped({ ...typed, [q.id]: e.target.value })} />
          )}
        </fieldset>
      ))}
      <button className="primary" disabled={busy || !complete}>Continue</button>
    </form>
  );
}
