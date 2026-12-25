import { fal, failure, HttpError, rateLimit, requireLogin } from "@/lib/server";
import { IMAGE_TYPES } from "@/lib/models";

const MAX_BYTES = 25 * 1024 * 1024;

export async function POST(req: Request) {
  try {
    requireLogin(req);
    rateLimit(req, "upload", 60);
    if (Number(req.headers.get("content-length") ?? 0) > MAX_BYTES + 100_000)
      throw new HttpError(413, "Files must be under 25 MB. For bigger ones, paste a link.");
    const file = (await req.formData()).get("file");
    if (!(file instanceof File) || !IMAGE_TYPES.includes(file.type))
      throw new HttpError(400, "Choose a JPG, PNG or WebP image.");
    if (file.size > MAX_BYTES) throw new HttpError(413, "Files must be under 25 MB. For bigger ones, paste a link.");
    const url = await fal.storage.upload(file, { lifecycle: { expiresIn: "30d" } });
    return Response.json({ url, mime: file.type, name: file.name });
  } catch (error) {
    return failure(error);
  }
}
