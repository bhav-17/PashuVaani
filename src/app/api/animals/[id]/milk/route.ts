import {
  badRequest,
  conflict,
  created,
  notFound,
  ok,
  parsePositiveInt,
  serverError,
} from "@/lib/http";
import { recordDailyMilk } from "@/lib/milk-service";
import {
  getAnimalById,
  getDailyMilkTrend,
  listMilkRecords,
} from "@/lib/repositories/farm-repository";
import { validateMilkInput } from "@/lib/validation";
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
    const records = listMilkRecords({ animalId: id }, auth.context.farm.id);
    const trend14Days = getDailyMilkTrend(14, id, auth.context.farm.id);
    return ok({ animal, records, trend14Days });
  } catch (err) {
    return serverError(err);
  }
}

export async function POST(
  request: Request,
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
    const body = (await request.json()) as Record<string, unknown>;
    const { data, error } = validateMilkInput({ ...body, animalId: id });
    if (error || !data) return badRequest(error ?? "Invalid milk entry.");

    const outcome = recordDailyMilk({ ...data, farmId: auth.context.farm.id });
    if (outcome.status === "not_found") return notFound(outcome.error);
    if (outcome.status === "conflict") {
      return conflict(
        `A milk entry of ${outcome.existing.quantityLitres} L already exists for this date.`,
        { existingRecord: outcome.existing }
      );
    }
    if (outcome.status === "updated") {
      return ok({ record: outcome.record, updated: true });
    }
    return created({ record: outcome.record, updated: false });
  } catch (err) {
    return serverError(err);
  }
}
