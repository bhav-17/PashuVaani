import { getActiveAiMode } from "@/lib/assistant/ai-provider";
import { getAppDatabase } from "@/lib/db/async-database";
import { getDatabaseConfig } from "@/lib/db/config";
import { ok, serverError } from "@/lib/http";

export const runtime = "nodejs";

export async function GET() {
  try {
    const config = getDatabaseConfig();
    await getAppDatabase().queryOne<{ ready: number }>("SELECT 1 AS ready");
    return ok({
      status: "ok",
      database: config.provider,
      aiMode: getActiveAiMode(),
    });
  } catch (err) {
    return serverError(err);
  }
}
