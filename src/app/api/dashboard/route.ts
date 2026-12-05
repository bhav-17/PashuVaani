import { ok, serverError } from "@/lib/http";
import { getDashboardData } from "@/lib/repositories/farm-repository";
import { requireFarmContext } from "@/lib/auth/guards";

export const runtime = "nodejs";

export async function GET() {
  try {
    const auth = await requireFarmContext();
    if (!auth.ok) return auth.response;
    return ok(getDashboardData(auth.context.farm.id));
  } catch (err) {
    return serverError(err);
  }
}
