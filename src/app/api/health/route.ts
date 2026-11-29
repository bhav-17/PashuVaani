import { getActiveAiMode } from "@/lib/assistant/ai-provider";
import { getDb } from "@/lib/db";
import { ok, serverError } from "@/lib/http";

export const runtime = "nodejs";

export async function GET() {
  try {
    const db = getDb();
    const row = db
      .prepare("SELECT COUNT(*) as count FROM animals")
      .get() as { count: number };
    return ok({
      status: "ok",
      database: "sqlite",
      animalsCount: row.count,
      aiMode: getActiveAiMode(),
    });
  } catch (err) {
    return serverError(err);
  }
}
