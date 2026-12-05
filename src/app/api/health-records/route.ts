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
  deleteHealthRecord,
  getAnimalById,
  listHealthRecords,
} from "@/lib/repositories/farm-repository";
import { validateHealthInput } from "@/lib/validation";
import { requireFarmPermission } from "@/lib/auth/guards";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const auth = await requireFarmPermission("health:read");
    if (!auth.ok) return auth.response;
    const { searchParams } = new URL(request.url);
    const animalIdParam = searchParams.get("animalId");
    const animalId = animalIdParam
      ? parsePositiveInt(animalIdParam) ?? undefined
      : undefined;
    const category = searchParams.get("category") ?? undefined;
    const search = searchParams.get("search") ?? undefined;

    const records = listHealthRecords({ animalId, category, search }, auth.context.farm.id);
    return ok({ records });
  } catch (err) {
    return serverError(err);
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireFarmPermission("health:write");
    if (!auth.ok) return auth.response;
    const body = (await request.json()) as Record<string, unknown>;
    const { data, error } = validateHealthInput(body);
    if (error || !data) return badRequest(error ?? "Invalid health entry.");

    const animal = getAnimalById(data.animalId, auth.context.farm.id);
    if (!animal) return notFound("Selected animal not found.");

    const record = createHealthRecord(data, auth.context.farm.id);
    return created({ record });
  } catch (err) {
    return serverError(err);
  }
}

export async function DELETE(request: Request) {
  try {
    const auth = await requireFarmPermission("health:delete");
    if (!auth.ok) return auth.response;
    const { searchParams } = new URL(request.url);
    const idParam = searchParams.get("id");
    const id = idParam ? parsePositiveInt(idParam) : null;
    if (!id) return badRequest("Valid record id is required.");
    const removed = deleteHealthRecord(id, auth.context.farm.id);
    if (!removed) return notFound("Health record not found.");
    return ok({ deleted: true });
  } catch (err) {
    return serverError(err);
  }
}
