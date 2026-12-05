import {
  badRequest,
  notFound,
  ok,
  parsePositiveInt,
  serverError,
} from "@/lib/http";
import { getAnimalByIdAsync } from "@/lib/repositories/animals-repository";
import { getTimelineEventsAsync } from "@/lib/repositories/farm-views-repository";
import { requireFarmPermission } from "@/lib/auth/guards";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireFarmPermission("milk:read");
    if (!auth.ok) return auth.response;
    const { id: rawId } = await context.params;
    const id = parsePositiveInt(rawId);
    if (!id) return badRequest("Invalid animal ID.");
    const animal = await getAnimalByIdAsync(id, auth.context.farm.id);
    if (!animal) return notFound("Animal not found.");
    const timeline = await getTimelineEventsAsync({ animalId: id }, auth.context.farm.id);
    return ok({ animal, timeline });
  } catch (err) {
    return serverError(err);
  }
}
