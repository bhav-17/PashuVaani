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

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const animalIdParam = searchParams.get("animalId");
    const animalId = animalIdParam
      ? parsePositiveInt(animalIdParam) ?? undefined
      : undefined;
    const category = searchParams.get("category") ?? undefined;
    const search = searchParams.get("search") ?? undefined;

    const records = listHealthRecords({ animalId, category, search });
    return ok({ records });
  } catch (err) {
    return serverError(err);
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const { data, error } = validateHealthInput(body);
    if (error || !data) return badRequest(error ?? "Invalid health entry.");

    const animal = getAnimalById(data.animalId);
    if (!animal) return notFound("Selected animal not found.");

    const record = createHealthRecord(data);
    return created({ record });
  } catch (err) {
    return serverError(err);
  }
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const idParam = searchParams.get("id");
    const id = idParam ? parsePositiveInt(idParam) : null;
    if (!id) return badRequest("Valid record id is required.");
    const removed = deleteHealthRecord(id);
    if (!removed) return notFound("Health record not found.");
    return ok({ deleted: true });
  } catch (err) {
    return serverError(err);
  }
}
