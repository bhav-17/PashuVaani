import {
  badRequest,
  conflict,
  created,
  notFound,
  ok,
  parsePositiveInt,
  serverError,
} from "@/lib/http";
import {
  getDailyMilkTrendAsync,
  listMilkRecordsAsync,
  recordDailyMilkAsync,
} from "@/lib/repositories/milk-repository";
import { getAnimalByIdAsync } from "@/lib/repositories/animals-repository";
import { validateMilkInput } from "@/lib/validation";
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
    const records = await listMilkRecordsAsync({ animalId: id }, auth.context.farm.id);
    const trend14Days = await getDailyMilkTrendAsync(14, id, auth.context.farm.id);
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
    const auth = await requireFarmPermission("milk:write");
    if (!auth.ok) return auth.response;
    const { id: rawId } = await context.params;
    const id = parsePositiveInt(rawId);
    if (!id) return badRequest("Invalid animal ID.");
    const animal = await getAnimalByIdAsync(id, auth.context.farm.id);
    if (!animal) return notFound("Animal not found.");
    const body = (await request.json()) as Record<string, unknown>;
    const { data, error } = validateMilkInput({ ...body, animalId: id });
    if (error || !data) return badRequest(error ?? "Invalid milk entry.");

    const outcome = await recordDailyMilkAsync(data, auth.context.farm.id);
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
