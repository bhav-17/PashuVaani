import { badRequest, ok, serverError } from "@/lib/http";
import {
  getFarmSettings,
  updateFarmSettings,
} from "@/lib/repositories/farm-repository";
import { validateFarmSettingsInput } from "@/lib/validation";

export const runtime = "nodejs";

export async function GET() {
  try {
    return ok(getFarmSettings());
  } catch (err) {
    return serverError(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const { data, error } = validateFarmSettingsInput(body);
    if (error || !data) return badRequest(error ?? "Invalid settings.");
    return ok(updateFarmSettings(data));
  } catch (err) {
    return serverError(err);
  }
}
