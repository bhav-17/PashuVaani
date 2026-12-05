import {
  badRequest,
  created,
  notFound,
  ok,
  parsePositiveInt,
  serverError,
} from "@/lib/http";
import { getAnimalByIdAsync } from "@/lib/repositories/animals-repository";
import {
  createHealthRecordAsync,
  listHealthRecordsAsync,
} from "@/lib/repositories/health-repository";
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
    const animal = await getAnimalByIdAsync(id, auth.context.farm.id);
    if (!animal) return notFound("Animal not found.");
    const records = await listHealthRecordsAsync({ animalId: id }, auth.context.farm.id);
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
    const animal = await getAnimalByIdAsync(id, auth.context.farm.id);
    if (!animal) return notFound("Animal not found.");

    const body = (await request.json()) as Record<string, unknown>;
    const { data, error } = validateHealthInput({ ...body, animalId: id });
    if (error || !data) return badRequest(error ?? "Invalid health entry.");

    const record = await createHealthRecordAsync(data, auth.context.farm.id);
    if (!record) return notFound("Animal not found.");
    return created({ record });
  } catch (err) {
    return serverError(err);
  }
}
