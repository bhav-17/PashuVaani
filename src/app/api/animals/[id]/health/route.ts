import {
  badRequest,
  created,
  notFound,
  ok,
  parsePositiveInt,
  serverError,
} from "@/lib/http";
import {
  createHealthRecord,
  getAnimalById,
  listHealthRecords,
} from "@/lib/repositories/farm-repository";
import { validateHealthInput } from "@/lib/validation";
import { requireFarmPermission } from "@/lib/auth/guards";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireFarmPermission("health:read");
    if (!auth.ok) return auth.response;
    const { id: rawId } = await context.params;
    const id = parsePositiveInt(rawId);
    if (!id) return badRequest("Invalid animal ID.");
    const animal = getAnimalById(id, auth.context.farm.id);
    if (!animal) return notFound("Animal not found.");
    const records = listHealthRecords({ animalId: id }, auth.context.farm.id);
    return ok({ animal, records });
  } catch (err) {
    return serverError(err);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireFarmPermission("health:write");
    if (!auth.ok) return auth.response;
    const { id: rawId } = await context.params;
    const id = parsePositiveInt(rawId);
    if (!id) return badRequest("Invalid animal ID.");
    const animal = getAnimalById(id, auth.context.farm.id);
    if (!animal) return notFound("Animal not found.");

    const body = (await request.json()) as Record<string, unknown>;
    const { data, error } = validateHealthInput({ ...body, animalId: id });
    if (error || !data) return badRequest(error ?? "Invalid health entry.");

    const record = createHealthRecord(data, auth.context.farm.id);
    return created({ record });
  } catch (err) {
    return serverError(err);
  }
}
