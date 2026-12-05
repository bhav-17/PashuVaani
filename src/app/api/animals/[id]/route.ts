import {
  badRequest,
  conflict,
  notFound,
  ok,
  parsePositiveInt,
  serverError,
} from "@/lib/http";
import { getAnimalProfileDataAsync } from "@/lib/repositories/async-animal-profile";
import {
  deleteAnimalAsync,
  getAnimalByTagAsync,
  updateAnimalAsync,
} from "@/lib/repositories/animals-repository";
import { validateAnimalInput } from "@/lib/validation";
import { requireFarmPermission } from "@/lib/auth/guards";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireFarmPermission("animals:read");
    if (!auth.ok) return auth.response;
    const { id: rawId } = await context.params;
    const id = parsePositiveInt(rawId);
    if (!id) return badRequest("Invalid animal ID.");
    const profile = await getAnimalProfileDataAsync(id, auth.context.farm.id);
    if (!profile) return notFound("Animal not found.");
    return ok(profile);
  } catch (err) {
    return serverError(err);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireFarmPermission("animals:write");
    if (!auth.ok) return auth.response;
    const { id: rawId } = await context.params;
    const id = parsePositiveInt(rawId);
    if (!id) return badRequest("Invalid animal ID.");
    const body = (await request.json()) as Record<string, unknown>;
    const { data, error } = validateAnimalInput(body);
    if (error || !data) return badRequest(error ?? "Invalid animal details.");

    const existingTag = await getAnimalByTagAsync(data.tagNumber, auth.context.farm.id);
    if (existingTag && existingTag.id !== id) {
      return conflict(
        `Tag number ${data.tagNumber} is already assigned to ${existingTag.name}.`
      );
    }

    const updated = await updateAnimalAsync(id, data, auth.context.farm.id);
    if (!updated) return notFound("Animal not found.");
    return ok({ animal: updated });
  } catch (err) {
    return serverError(err);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireFarmPermission("animals:write");
    if (!auth.ok) return auth.response;
    const { id: rawId } = await context.params;
    const id = parsePositiveInt(rawId);
    if (!id) return badRequest("Invalid animal ID.");
    const removed = await deleteAnimalAsync(id, auth.context.farm.id);
    if (!removed) return notFound("Animal not found.");
    return ok({ deleted: true });
  } catch (err) {
    return serverError(err);
  }
}
