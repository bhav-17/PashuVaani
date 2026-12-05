import { ok, serverError } from "@/lib/http";
import { getDashboardDataAsync } from "@/lib/repositories/farm-views-repository";
import { requireFarmPermission } from "@/lib/auth/guards";

export const runtime = "nodejs";

export async function GET() {
  try {
    const auth = await requireFarmPermission("settings:read");
    if (!auth.ok) return auth.response;
    return ok(await getDashboardDataAsync(auth.context.farm.id));
  } catch (err) {
    return serverError(err);
  }
}
