import {
  badRequest,
  notFound,
  ok,
  parsePositiveInt,
  serverError,
} from "@/lib/http";
import {
  deleteReminderAsync,
  updateReminderAsync,
} from "@/lib/repositories/reminder-repository";
import { isValidISODate } from "@/lib/dates";
import { requireFarmPermission } from "@/lib/auth/guards";
import {
  REMINDER_CATEGORIES,
  type ReminderCategory,
  type ReminderStatus,
} from "@/types/animal";

export const runtime = "nodejs";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireFarmPermission("reminders:write");
    if (!auth.ok) return auth.response;
    const { id: rawId } = await context.params;
    const id = parsePositiveInt(rawId);
    if (!id) return badRequest("Invalid reminder ID.");

    const body = (await request.json()) as Record<string, unknown>;
    const patch: Partial<{
      title: string;
      category: ReminderCategory;
      dueDate: string;
      notes: string | null;
      status: ReminderStatus;
    }> = {};

    if (typeof body.title === "string" && body.title.trim()) {
      patch.title = body.title.trim();
    }
    if (typeof body.category === "string") {
      if (!REMINDER_CATEGORIES.includes(body.category as ReminderCategory)) {
        return badRequest("Invalid reminder category.");
      }
      patch.category = body.category as ReminderCategory;
    }
    if (typeof body.dueDate === "string" && body.dueDate.trim()) {
      if (!isValidISODate(body.dueDate.trim())) {
        return badRequest("Due date must be YYYY-MM-DD.");
      }
      patch.dueDate = body.dueDate.trim();
    }
    if (body.notes !== undefined) {
      patch.notes =
        typeof body.notes === "string" && body.notes.trim()
          ? body.notes.trim()
          : null;
    }
    if (body.status === "pending" || body.status === "completed") {
      patch.status = body.status;
    }

    const updated = await updateReminderAsync(id, patch, auth.context.farm.id);
    if (!updated) return notFound("Reminder not found.");
    return ok({ reminder: updated });
  } catch (err) {
    return serverError(err);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireFarmPermission("reminders:delete");
    if (!auth.ok) return auth.response;
    const { id: rawId } = await context.params;
    const id = parsePositiveInt(rawId);
    if (!id) return badRequest("Invalid reminder ID.");
    const removed = await deleteReminderAsync(id, auth.context.farm.id);
    if (!removed) return notFound("Reminder not found.");
    return ok({ deleted: true });
  } catch (err) {
    return serverError(err);
  }
}
