import {
  badRequest,
  conflict,
  created,
  ok,
  serverError,
} from "@/lib/http";
import {
  createAnimal,
  getAnimalByTag,
  listAnimals,
} from "@/lib/repositories/farm-repository";
import { validateAnimalInput } from "@/lib/validation";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search") ?? undefined;
    const species = searchParams.get("species") ?? undefined;
    const animals = listAnimals({ search, species });
    return ok({ animals });
  } catch (err) {
    return serverError(err);
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const { data, error } = validateAnimalInput(body);
    if (error || !data) {
      return badRequest(error ?? "Invalid animal details.");
    }
    const duplicate = getAnimalByTag(data.tagNumber);
    if (duplicate) {
      return conflict(
        `Tag number ${data.tagNumber} is already registered to ${duplicate.name}.`,
        { existingAnimalId: duplicate.id }
      );
    }
    const animal = createAnimal(data);
    return created({ animal });
  } catch (err) {
    return serverError(err);
  }
}
