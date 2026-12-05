import {
  badRequest,
  notFound,
  ok,
  parsePositiveInt,
  serverError,
} from "@/lib/http";
import {
  getAnimalById,
  getTimelineEvents,
} from "@/lib/repositories/farm-repository";
import { requireFarmContext } from "@/lib/auth/guards";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireFarmContext();
    if (!auth.ok) return auth.response;
    const { id: rawId } = await context.params;
    const id = parsePositiveInt(rawId);
    if (!id) return badRequest("Invalid animal ID.");
    const animal = getAnimalById(id, auth.context.farm.id);
    if (!animal) return notFound("Animal not found.");
    const timeline = getTimelineEvents({ animalId: id });
    return ok({ animal, timeline });
  } catch (err) {
    return serverError(err);
  }
}
