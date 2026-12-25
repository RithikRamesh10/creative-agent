import type { AgentResponseView } from "@fal-ai/client";
import { ALLOWED_MODELS } from "./models";
import type { InputRequest, Media, TurnView } from "./types";

export function toView(r: AgentResponseView): TurnView {
  const media: Media[] = r.artifacts.flatMap((a) => {
    const files = a.files ?? [];
    const file = files.find((f) => /^(image|video|audio)\//.test(f.mime_type)) ?? files[0];
    return file ? [{ id: a.id, type: a.media_type ?? "file", url: file.url, mime: file.mime_type }] : [];
  });

  // Plans and other rich blocks carry a plain-text fallback; show that.
  const blocks = r.output.flatMap((item) =>
    item.type === "message" ? item.content.flatMap((p) => (p.type === "fal.block" ? [p.fallback_text] : [])) : [],
  );

  const planned = r.output.flatMap((item) =>
    item.type === "message"
      ? item.content.flatMap((p) => {
          if (p.type !== "fal.block" || p.kind !== "plan") return [];
          const steps = (p.data as { steps?: { endpoint_id?: string }[] } | null)?.steps ?? [];
          return steps.flatMap((s) => (s.endpoint_id ? [s.endpoint_id] : []));
        })
      : [],
  );
  const models = [...new Set(planned)];
  const outside = models.filter((m) => !ALLOWED_MODELS.includes(m));

  const tasks = r.output.flatMap((item) => {
    if (item.type !== "fal.operation") return [];
    const p = item.progress;
    const detail = item.error?.message ?? p?.message ?? (p?.total ? `${p.completed} of ${p.total}` : undefined);
    return [{ id: item.id, name: item.name, status: item.status, detail }];
  });

  const inputs: InputRequest[] = r.pending_inputs.map((i) => {
    if (i.kind === "approval") {
      const target = r.output.find((item) => item.id === i.target.item_id);
      const detail = [
        target?.type === "fal.operation" ? target.name : "",
        models.length ? `Models: ${models.join(", ")}` : "",
        outside.length ? "Warning: this includes a model your key may not allow." : "",
      ].filter(Boolean).join(" · ") || undefined;
      return { id: i.id, kind: "approval", prompt: i.prompt, detail, choices: i.accepted_answers };
    }
    return {
      id: i.id,
      kind: "clarification",
      prompt: i.prompt,
      questions: i.questions.map((q) => ({
        id: q.id,
        text: q.text,
        multiple: q.multiple,
        allowText: q.allow_text,
        options: q.options,
      })),
    };
  });

  const finished = ["completed", "incomplete", "failed", "cancelled"].includes(r.status);
  return {
    id: r.id,
    status: r.status,
    stopped: finished || r.fal.phase === "waiting_for_input" || r.fal.pending_submission !== undefined,
    text: [r.output_text, ...blocks].filter(Boolean).join("\n\n"),
    tasks,
    media,
    inputs,
    error: r.fal.pending_submission?.error.message ?? r.error?.message,
  };
}
