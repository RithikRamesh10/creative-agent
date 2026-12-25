import { failure, rateLimit, requireLogin } from "@/lib/server";

export async function POST(req: Request) {
  try {
    rateLimit(req, "login", 20); // slows down password guessing
    requireLogin(req);
    return Response.json({ ok: true });
  } catch (error) {
    return failure(error);
  }
}
