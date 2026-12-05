import { createHash, randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { badRequest, created, serverError } from "@/lib/http";
import { requireFarmPermission } from "@/lib/auth/guards";
import { getS3StorageConfig, uploadToS3CompatibleStorage } from "@/lib/storage/s3";

export const runtime = "nodejs";

const MAX_BYTES = 6 * 1024 * 1024;

function detectImage(bytes: Buffer): { mime: string; extension: string } | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { mime: "image/jpeg", extension: ".jpg" };
  }
  if (
    bytes.length >= 8 &&
    bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return { mime: "image/png", extension: ".png" };
  }
  if (
    bytes.length >= 12 &&
    bytes.toString("ascii", 0, 4) === "RIFF" &&
    bytes.toString("ascii", 8, 12) === "WEBP"
  ) {
    return { mime: "image/webp", extension: ".webp" };
  }
  return null;
}

export async function POST(request: Request) {
  try {
    const auth = await requireFarmPermission("animals:write");
    if (!auth.ok) return auth.response;

    const s3Config = getS3StorageConfig();
    const allowLocalUploads =
      process.env.NODE_ENV !== "production" ||
      process.env.PASHUVAANI_ALLOW_LOCAL_UPLOADS?.trim().toLowerCase() === "true";
    if (!s3Config && !allowLocalUploads) {
      return Response.json(
        {
          error: "Persistent image storage is not configured for this deployment.",
          code: "UPLOAD_STORAGE_NOT_CONFIGURED",
        },
        { status: 503 }
      );
    }

    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File) || file.size === 0) {
      return badRequest("Please select a valid image file.");
    }
    if (file.size > MAX_BYTES) {
      return badRequest("Image must be 6 MB or smaller.");
    }

    const bytes = Buffer.from(await file.arrayBuffer());
    const detected = detectImage(bytes);
    const declaredType = file.type.toLowerCase() === "image/jpg" ? "image/jpeg" : file.type.toLowerCase();
    if (!detected || detected.mime !== declaredType) {
      return badRequest("The file contents must match a JPEG, PNG, or WebP image.");
    }

    // Hash the server-derived farm ID for a safe, non-guessable directory name.
    const farmDirectory = createHash("sha256")
      .update(auth.context.farm.id)
      .digest("hex")
      .slice(0, 32);
    const filename = `animal-${randomUUID()}${detected.extension}`;
    const objectKey = `farms/${farmDirectory}/animals/${filename}`;

    if (s3Config) {
      const url = await uploadToS3CompatibleStorage({
        key: objectKey,
        body: bytes,
        contentType: detected.mime,
      });
      return created({ url, storage: "s3-compatible" });
    }

    const uploadsRoot = path.resolve(process.cwd(), "public", "uploads", farmDirectory);
    await mkdir(uploadsRoot, { recursive: true });
    await writeFile(path.join(uploadsRoot, filename), bytes, { flag: "wx" });

    return created({
      url: `/uploads/${farmDirectory}/${filename}`,
      storage: "local",
    });
  } catch (error) {
    return serverError(error, "Failed to upload photograph.");
  }
}
