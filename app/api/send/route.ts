import type { AgentInputContent } from "@fal-ai/client";
import { IMAGE_MODELS, IMAGE_TYPES, PREFERENCE } from "@/lib/models";
import { agent, failure, HttpError, rateLimit, requireChat, requireLogin, signChat } from "@/lib/server";
import { toView } from "@/lib/view";

/** Start one turn. Returns as soon as fal accepts it; progress is streamed separately. */
export async function POST(req: Request) {
  try {
    requireLogin(req);
    const body = await req.json();
    const { prompt, attachments = [], artifactIds = [], chat, key, confirm, model } = body;
    if (typeof prompt !== "string" || !prompt.trim() || prompt.length > 4000)
      throw new HttpError(400, "Write a request of up to 4,000 characters.");
    if (typeof key !== "string" || !key || key.length > 200) throw new HttpError(400, "Missing request key.");
    if (!Array.isArray(attachments) || !Array.isArray(artifactIds) || attachments.length + artifactIds.length > 8)
      throw new HttpError(400, "Attach at most 8 items.");
    const conversation = chat ? requireChat(chat.id, chat.token) : undefined;
    if (model !== undefined && !IMAGE_MODELS.some((m) => m.id === model))
      throw new HttpError(400, "That model isn't available.");
    rateLimit(req, "send");

    const content: AgentInputContent[] = [
      { type: "input_text", text: prompt },
      { type: "input_text", text: PREFERENCE },
    ];
    for (const a of attachments) {
      if (typeof a?.url !== "string" || !a.url.startsWith("https://"))
        throw new HttpError(400, "Attachment links must start with https://");
      const mime = typeof a.mime === "string" ? a.mime : "";
      if ((mime && !IMAGE_TYPES.includes(mime)) || /\.(ico|svg|gif|bmp|tiff?|mp4|webm|mov)($|\?)/i.test(a.url))
        throw new HttpError(400, "Attach a JPG, PNG or WebP image.");
      content.push({ type: "input_image", image_url: a.url });
    }
    for (const id of artifactIds) content.push({ type: "fal.input_artifact", artifact_id: String(id) });

    const response = await agent.responses.create(
      {
        input: [{ role: "user", content }],
        conversation,
        fal: {
          on_ambiguity: "ask", // ask the user instead of guessing
          generation_settings_overrides: {
            reviewBeforeGenerating: confirm !== false,
            ...(model && { preferredModels: { "text-to-image": model } }),
          },
        },
      },
      // Same key on retry means fal won't run (or charge for) the task twice.
      { idempotencyKey: key },
    );
    const id = response.fal.conversation_id;
    return Response.json({ view: toView(response), chat: { id, token: signChat(id) } });
  } catch (error) {
    return failure(error);
  }
}
