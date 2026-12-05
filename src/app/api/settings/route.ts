import { badRequest, ok, serverError } from "@/lib/http";
import {
  getFarmSettingsAsync,
  updateFarmSettingsAsync,
} from "@/lib/repositories/settings-repository";
import { validateFarmSettingsInput } from "@/lib/validation";
import { requireFarmContext } from "@/lib/auth/guards";

export const runtime = "nodejs";

export async function GET() {
  try {
    const auth = await requireFarmContext();
    if (!auth.ok) return auth.response;
    return ok({ settings: await getFarmSettingsAsync(auth.context.farm.id) });
  } catch (err) {
    return serverError(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = await requireFarmContext();
    if (!auth.ok) return auth.response;
    const body = (await request.json()) as Record<string, unknown>;
    const { data, error } = validateFarmSettingsInput(body);
    if (error || !data) return badRequest(error ?? "Invalid settings.");
    return ok({ settings: await updateFarmSettingsAsync(data, auth.context.farm.id) });
  } catch (err) {
    return serverError(err);
  }
}
