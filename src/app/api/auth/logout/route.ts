import { destroyUserSessionAsync } from "@/lib/auth/session";
import { ok, serverError } from "@/lib/http";

export const runtime = "nodejs";

export async function POST() {
  try {
    await destroyUserSessionAsync();
    return ok({ success: true });
  } catch (error) {
    return serverError(error, "Could not sign out.");
  }
}
