import { getDatabaseConfig } from "@/lib/db/config";
import { getDatabaseHealth } from "@/lib/db/health";
import { ok, serverError } from "@/lib/http";
import { getActiveAiMode } from "@/lib/assistant/ai-provider";

export const runtime = "nodejs";

export async function GET() {
  try {
    const config = getDatabaseConfig();
    const database = await getDatabaseHealth(undefined, config.provider);
    return ok({
      ...database,
      aiMode: getActiveAiMode(),
    });
  } catch (err) {
    return serverError(err);
  }
}
