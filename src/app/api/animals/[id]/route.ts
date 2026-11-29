import {
  badRequest,
  conflict,
  notFound,
  ok,
  parsePositiveInt,
  serverError,
} from "@/lib/http";
import {
  deleteAnimal,
  getAnimalByTag,
  getAnimalProfileData,
  updateAnimal,
} from "@/lib/repositories/farm-repository";
import { validateAnimalInput } from "@/lib/validation";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: rawId } = await context.params;
    const id = parsePositiveInt(rawId);
    if (!id) return badRequest("Invalid animal ID.");
    const profile = getAnimalProfileData(id);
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
    const { id: rawId } = await context.params;
    const id = parsePositiveInt(rawId);
    if (!id) return badRequest("Invalid animal ID.");
    const body = (await request.json()) as Record<string, unknown>;
    const { data, error } = validateAnimalInput(body);
    if (error || !data) return badRequest(error ?? "Invalid animal details.");

    const existingTag = getAnimalByTag(data.tagNumber);
    if (existingTag && existingTag.id !== id) {
      return conflict(
        `Tag number ${data.tagNumber} is already assigned to ${existingTag.name}.`
      );
    }

    const updated = updateAnimal(id, data);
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
    const { id: rawId } = await context.params;
    const id = parsePositiveInt(rawId);
    if (!id) return badRequest("Invalid animal ID.");
    const removed = deleteAnimal(id);
    if (!removed) return notFound("Animal not found.");
    return ok({ deleted: true });
  } catch (err) {
    return serverError(err);
  }
}
