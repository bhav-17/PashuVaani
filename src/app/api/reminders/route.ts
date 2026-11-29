import {
  badRequest,
  created,
  notFound,
  ok,
  parsePositiveInt,
  serverError,
} from "@/lib/http";
import {
  createReminder,
  getAnimalById,
  listReminders,
} from "@/lib/repositories/farm-repository";
import { validateReminderInput } from "@/lib/validation";
import { getTodayISO } from "@/lib/dates";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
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

    const reminders = listReminders({ animalId, status });
    return ok({ today: getTodayISO(), reminders });
  } catch (err) {
    return serverError(err);
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const { data, error } = validateReminderInput(body);
    if (error || !data) return badRequest(error ?? "Invalid reminder.");

    const animal = getAnimalById(data.animalId);
    if (!animal) return notFound("Selected animal not found.");

    const reminder = createReminder(data);
    return created({ reminder });
  } catch (err) {
    return serverError(err);
  }
}
