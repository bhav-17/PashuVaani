import { ok, serverError } from "@/lib/http";
import { getDashboardData } from "@/lib/repositories/farm-repository";

export const runtime = "nodejs";

export async function GET() {
  try {
    return ok(getDashboardData());
  } catch (err) {
    return serverError(err);
  }
}
