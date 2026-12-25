import { agent, failure, ownedResponse, requireLogin } from "@/lib/server";
import { toView } from "@/lib/view";

/** Answer the agent's question or approval; the same task then resumes. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    requireLogin(req);
    const { id } = await params;
    const { chat, inputId, answer, key } = await req.json();
    await ownedResponse(id, chat?.id, chat?.token);
    const response = await agent.responses.answer(
      id,
      { input_request_id: inputId, answer },
      { idempotencyKey: key },
    );
    return Response.json({ view: toView(response) });
  } catch (error) {
    return failure(error);
  }
}
