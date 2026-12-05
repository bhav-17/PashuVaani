import { badRequest, ok, serverError } from "@/lib/http";
import {
  getFarmSettings,
  updateFarmSettings,
} from "@/lib/repositories/farm-repository";
import { validateFarmSettingsInput } from "@/lib/validation";
import { requireFarmPermission } from "@/lib/auth/guards";

export const runtime = "nodejs";

export async function GET() {
  try {
    const auth = await requireFarmPermission("settings:read");
    if (!auth.ok) return auth.response;
    return ok(getFarmSettings(auth.context.farm.id));
  } catch (err) {
    return serverError(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = await requireFarmPermission("settings:write");
    if (!auth.ok) return auth.response;
    const body = (await request.json()) as Record<string, unknown>;
    const { data, error } = validateFarmSettingsInput(body);
    if (error || !data) return badRequest(error ?? "Invalid settings.");
    return ok(updateFarmSettings(data, auth.context.farm.id));
  } catch (err) {
    return serverError(err);
  }
}
