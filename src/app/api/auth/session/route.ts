import { getAuthenticatedUserAsync } from "@/lib/auth/session";
import { ok, serverError } from "@/lib/http";

export const runtime = "nodejs";

export async function GET() {
  try {
    return ok({ user: await getAuthenticatedUserAsync() });
  } catch (error) {
    return serverError(error, "Could not load the current session.");
  }
}
