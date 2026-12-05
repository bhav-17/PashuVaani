import {
  badRequest,
  notFound,
  ok,
  parsePositiveInt,
  serverError,
} from "@/lib/http";
import {
  deleteMilkRecordAsync,
  updateMilkRecordAsync,
} from "@/lib/repositories/milk-repository";
import { isValidISODate } from "@/lib/dates";
import { requireFarmPermission } from "@/lib/auth/guards";

export const runtime = "nodejs";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireFarmPermission("milk:write");
    if (!auth.ok) return auth.response;
    const { id: rawId } = await context.params;
    const id = parsePositiveInt(rawId);
    if (!id) return badRequest("Invalid milk record ID.");

    const body = (await request.json()) as Record<string, unknown>;
    let quantityLitres: number | undefined;
    if (body.quantityLitres !== undefined) {
      const q = Number(body.quantityLitres);
      if (!Number.isFinite(q) || q <= 0 || q > 120) {
        return badRequest("Milk quantity must be between 0.1 and 120 litres.");
      }
      quantityLitres = Math.round(q * 100) / 100;
    }

    let recordDate: string | undefined;
    if (typeof body.recordDate === "string" && body.recordDate.trim()) {
      if (!isValidISODate(body.recordDate.trim())) {
        return badRequest("Invalid date format.");
      }
      recordDate = body.recordDate.trim();
    }

    const notes =
      body.notes !== undefined
        ? typeof body.notes === "string" && body.notes.trim()
          ? body.notes.trim()
          : null
        : undefined;

    const updated = await updateMilkRecordAsync(id, { quantityLitres, notes, recordDate }, auth.context.farm.id);
    if (!updated) return notFound("Milk record not found.");
    return ok({ record: updated });
  } catch (err) {
    return serverError(err);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireFarmPermission("milk:write");
    if (!auth.ok) return auth.response;
    const { id: rawId } = await context.params;
    const id = parsePositiveInt(rawId);
    if (!id) return badRequest("Invalid milk record ID.");
    const removed = await deleteMilkRecordAsync(id, auth.context.farm.id);
    if (!removed) return notFound("Milk record not found.");
    return ok({ deleted: true });
  } catch (err) {
    return serverError(err);
  }
}
