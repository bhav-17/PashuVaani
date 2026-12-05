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
  createReminderAsync,
  listRemindersAsync,
} from "@/lib/repositories/reminder-repository";
import { validateReminderInput } from "@/lib/validation";
import { getTodayISO } from "@/lib/dates";
import { requireFarmPermission } from "@/lib/auth/guards";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const auth = await requireFarmPermission("reminders:read");
    if (!auth.ok) return auth.response;
    const { searchParams } = new URL(request.url);
    const animalIdParam = searchParams.get("animalId");
    const animalId = animalIdParam
      ? parsePositiveInt(animalIdParam) ?? undefined
      : undefined;
    const statusParam = searchParams.get("status") ?? "all";
    const allowed = new Set([
      "all",
      "pending",
      "overdue",
      "today",
      "upcoming",
      "completed",
    ]);
    const status = allowed.has(statusParam)
      ? (statusParam as
          | "all"
          | "pending"
          | "overdue"
          | "today"
          | "upcoming"
          | "completed")
      : "all";

    const reminders = await listRemindersAsync({ animalId, status }, auth.context.farm.id);
    return ok({ today: getTodayISO(), reminders });
  } catch (err) {
    return serverError(err);
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireFarmPermission("reminders:write");
    if (!auth.ok) return auth.response;
    const body = (await request.json()) as Record<string, unknown>;
    const { data, error } = validateReminderInput(body);
    if (error || !data) return badRequest(error ?? "Invalid reminder.");

    const animal = await getAnimalByIdAsync(data.animalId, auth.context.farm.id);
    if (!animal) return notFound("Selected animal not found.");

    const reminder = await createReminderAsync(data, auth.context.farm.id);
    if (!reminder) return notFound("Selected animal not found.");
    return created({ reminder });
  } catch (err) {
    return serverError(err);
  }
}
