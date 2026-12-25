import { agent, failure, ownedResponse, requireLogin } from "@/lib/server";
import { toView } from "@/lib/view";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    requireLogin(req);
    const { id } = await params;
    const { chat } = await req.json();
    await ownedResponse(id, chat?.id, chat?.token);
    return Response.json({ view: toView(await agent.responses.cancel(id)) });
  } catch (error) {
    return failure(error);
  }
}
