import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { badRequest, created, serverError } from "@/lib/http";

export const runtime = "nodejs";

const MAX_BYTES = 6 * 1024 * 1024; // 6 MB
const MIME_TO_EXT: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/jpg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File) || file.size === 0) {
      return badRequest("Please select a valid image file.");
    }
    if (file.size > MAX_BYTES) {
      return badRequest("Image must be 6 MB or smaller.");
    }

    const ext = MIME_TO_EXT[file.type.toLowerCase()];
    if (!ext) {
      return badRequest("Supported formats are JPEG, PNG, and WebP.");
    }

    const uploadsDir = path.resolve(process.cwd(), "public", "uploads");
    if (!fs.existsSync(uploadsDir)) {
      fs.mkdirSync(uploadsDir, { recursive: true });
    }

    const filename = `animal-${Date.now()}-${crypto.randomBytes(4).toString("hex")}${ext}`;
    const fullPath = path.join(uploadsDir, filename);
    const arrayBuffer = await file.arrayBuffer();
    fs.writeFileSync(fullPath, Buffer.from(arrayBuffer));

    return created({ url: `/uploads/${filename}` });
  } catch (err) {
    return serverError(err, "Failed to upload photograph.");
  }
}
