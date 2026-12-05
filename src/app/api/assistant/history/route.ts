import { ok, parsePositiveInt, serverError } from "@/lib/http";
import {
  clearAssistantTurns,
  listAssistantTurns,
} from "@/lib/repositories/farm-repository";
import { requireFarmContext } from "@/lib/auth/guards";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const auth = await requireFarmContext();
    if (!auth.ok) return auth.response;
    const { searchParams } = new URL(request.url);
    const animalParam = searchParams.get("animalId");
    const animalId = animalParam
      ? parsePositiveInt(animalParam) ?? undefined
      : undefined;
    const turns = listAssistantTurns({ animalId, limit: 15 }, auth.context.farm.id);
    return ok({ turns });
  } catch (err) {
    return serverError(err);
  }
}

export async function DELETE(request: Request) {
  try {
    const auth = await requireFarmContext();
    if (!auth.ok) return auth.response;
    const { searchParams } = new URL(request.url);
    const animalParam = searchParams.get("animalId");
    const animalId = animalParam
      ? parsePositiveInt(animalParam) ?? undefined
      : undefined;
    clearAssistantTurns(animalId, auth.context.farm.id);
    return ok({ cleared: true });
  } catch (err) {
    return serverError(err);
  }
}
