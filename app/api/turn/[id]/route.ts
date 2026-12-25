import { agent, failure, friendly, ownedResponse, requireLogin } from "@/lib/server";
import { toView } from "@/lib/view";

export const maxDuration = 300; // seconds, for hosts that cap request length

/** Stream a turn's progress as one JSON snapshot per line. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    requireLogin(req);
    const { id } = await params;
    const query = new URL(req.url).searchParams;
    await ownedResponse(id, query.get("chat"), req.headers.get("x-chat-token"));

    const stop = new AbortController(); // stops our watching only, not the task
    req.signal.addEventListener("abort", () => stop.abort());
    const encoder = new TextEncoder();

    const body = new ReadableStream({
      async start(controller) {
        const send = (data: unknown) => controller.enqueue(encoder.encode(JSON.stringify(data) + "\n"));
        try {
          for await (const snapshot of agent.responses.stream(id, { signal: stop.signal })) send(toView(snapshot));
        } catch (error) {
          if (!stop.signal.aborted) send({ streamError: friendly(error).message });
        }
        if (!stop.signal.aborted) controller.close();
      },
      cancel() {
        stop.abort();
      },
    });
    return new Response(body, {
      headers: { "Content-Type": "application/x-ndjson", "Cache-Control": "no-cache, no-transform" },
    });
  } catch (error) {
    return failure(error);
  }
}
