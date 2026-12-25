import type { AgentConversationItem } from "@fal-ai/client";
import { agent, failure, requireChat, requireLogin } from "@/lib/server";
import { PREFERENCE_TAG } from "@/lib/models";
import type { Turn } from "@/lib/types";
import { toView } from "@/lib/view";

/** Rebuild a past chat from fal's stored items, so we need no database. */
export async function GET(req: Request) {
  try {
    requireLogin(req);
    const query = new URL(req.url).searchParams;
    const id = requireChat(query.get("chat"), req.headers.get("x-chat-token"));

    // Cost is a nice-to-have: never fail the whole chat because of it.
    const readCost = () =>
      agent.conversations
        .generationSummary(id)
        .then((s) => s.totalCostNanoUsd / 1e9)
        .catch(() => null);
    if (query.get("only") === "cost") return Response.json({ cost: await readCost() });

    const items: AgentConversationItem[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < 10; page++) {
      const result = await agent.conversations.items.list(id, { cursor, limit: 100 });
      items.push(...result.data);
      if (!result.next_cursor) break;
      cursor = result.next_cursor;
    }
    items.sort((a, b) => a.sequence_number - b.sequence_number);

    const prompts = new Map<string, { prompt: string; attachments: string[] }>();
    for (const item of items) {
      if (item.type !== "input" || !item.response_id) continue;
      const parts = typeof item.input === "string" ? [{ type: "input_text" as const, text: item.input }] : item.input[0].content;
      prompts.set(item.response_id, {
        prompt: parts.flatMap((p) => (p.type === "input_text" && !p.text.startsWith(PREFERENCE_TAG) && !p.text.startsWith("[App rules]") ? [p.text] : [])).join("\n"),
        attachments: parts.flatMap((p) =>
          p.type === "input_image" ? [p.image_url] : p.type === "input_file" ? [p.file_url] : [],
        ),
      });
    }

    const turns: Turn[] = await Promise.all(
      [...prompts].slice(-20).map(async ([responseId, input]) => ({
        key: responseId,
        ...input,
        view: toView(await agent.responses.retrieve(responseId)),
      })),
    );

    return Response.json({ turns, cost: await readCost() });
  } catch (error) {
    return failure(error);
  }
}
