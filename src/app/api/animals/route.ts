import {
  badRequest,
  conflict,
  created,
  ok,
  serverError,
} from "@/lib/http";
import {
  createAnimalAsync,
  getAnimalByTagAsync,
  listAnimalsAsync,
} from "@/lib/repositories/animals-repository";
import { validateAnimalInput } from "@/lib/validation";
import { requireFarmPermission } from "@/lib/auth/guards";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const auth = await requireFarmPermission("animals:read");
    if (!auth.ok) return auth.response;
    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search") ?? undefined;
    const species = searchParams.get("species") ?? undefined;
    const animals = await listAnimalsAsync({ search, species }, auth.context.farm.id);
    return ok({ animals });
  } catch (err) {
    return serverError(err);
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireFarmPermission("animals:write");
    if (!auth.ok) return auth.response;
    const body = (await request.json()) as Record<string, unknown>;
    const { data, error } = validateAnimalInput(body);
    if (error || !data) {
      return badRequest(error ?? "Invalid animal details.");
    }
    const duplicate = await getAnimalByTagAsync(data.tagNumber, auth.context.farm.id);
    if (duplicate) {
      return conflict(
        `Tag number ${data.tagNumber} is already registered to ${duplicate.name}.`,
        { existingAnimalId: duplicate.id }
      );
    }
    const animal = await createAnimalAsync(data, auth.context.farm.id);
    return created({ animal });
  } catch (err) {
    return serverError(err);
  }
}
