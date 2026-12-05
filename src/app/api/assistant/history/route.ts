import { ok, parsePositiveInt, serverError } from "@/lib/http";
import {
  clearAssistantTurnsAsync,
  listAssistantTurnsAsync,
} from "@/lib/repositories/assistant-repository";
import { requireFarmPermission } from "@/lib/auth/guards";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const auth = await requireFarmPermission("assistant:use");
    if (!auth.ok) return auth.response;
    const { searchParams } = new URL(request.url);
    const animalParam = searchParams.get("animalId");
    const animalId = animalParam
      ? parsePositiveInt(animalParam) ?? undefined
      : undefined;
    const turns = await listAssistantTurnsAsync({ animalId, limit: 15 }, auth.context.farm.id);
    return ok({ turns });
  } catch (err) {
    return serverError(err);
  }
}

export async function DELETE(request: Request) {
  try {
    const auth = await requireFarmPermission("assistant:use");
    if (!auth.ok) return auth.response;
    const { searchParams } = new URL(request.url);
    const animalParam = searchParams.get("animalId");
    const animalId = animalParam
      ? parsePositiveInt(animalParam) ?? undefined
      : undefined;
    await clearAssistantTurnsAsync(animalId, auth.context.farm.id);
    return ok({ cleared: true });
  } catch (err) {
    return serverError(err);
  }
}
