import { ok, parsePositiveInt, serverError } from "@/lib/http";
import {
  clearAssistantTurns,
  listAssistantTurns,
} from "@/lib/repositories/farm-repository";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const animalParam = searchParams.get("animalId");
    const animalId = animalParam
      ? parsePositiveInt(animalParam) ?? undefined
      : undefined;
    const turns = listAssistantTurns({ animalId, limit: 15 });
    return ok({ turns });
  } catch (err) {
    return serverError(err);
  }
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const animalParam = searchParams.get("animalId");
    const animalId = animalParam
      ? parsePositiveInt(animalParam) ?? undefined
      : undefined;
    clearAssistantTurns(animalId);
    return ok({ cleared: true });
  } catch (err) {
    return serverError(err);
  }
}
