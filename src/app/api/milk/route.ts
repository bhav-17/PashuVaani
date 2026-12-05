import {
  badRequest,
  conflict,
  created,
  notFound,
  ok,
  parsePositiveInt,
  serverError,
} from "@/lib/http";
import {
  getDailyMilkTrendAsync,
  getPerAnimalMilkSummaryAsync,
  listMilkRecordsAsync,
  recordDailyMilkAsync,
} from "@/lib/repositories/milk-repository";
import { validateMilkInput } from "@/lib/validation";
import { getTodayISO } from "@/lib/dates";
import { requireFarmPermission } from "@/lib/auth/guards";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const auth = await requireFarmPermission("milk:read");
    if (!auth.ok) return auth.response;
    const { searchParams } = new URL(request.url);
    const animalIdParam = searchParams.get("animalId");
    const animalId = animalIdParam
      ? parsePositiveInt(animalIdParam) ?? undefined
      : undefined;
    const daysParam = searchParams.get("days");
    const days = daysParam ? Math.min(90, Math.max(7, Number(daysParam) || 14)) : 14;

    const records = await listMilkRecordsAsync({ animalId }, auth.context.farm.id);
    const trend = await getDailyMilkTrendAsync(days, animalId, auth.context.farm.id);
    const perAnimal = await getPerAnimalMilkSummaryAsync(auth.context.farm.id);
    const today = getTodayISO();

    const todayTotal =
      Math.round(
        records
          .filter((r) => r.recordDate === today)
          .reduce((s, r) => s + r.quantityLitres, 0) * 100
      ) / 100;

    const totalAllTime =
      Math.round(records.reduce((s, r) => s + r.quantityLitres, 0) * 100) / 100;

    const distinctDates = new Set(records.map((r) => r.recordDate));
    const recordedDays = distinctDates.size;
    const averagePerRecordedDay =
      recordedDays > 0
        ? Math.round((totalAllTime / recordedDays) * 10) / 10
        : null;

    return ok({
      today,
      summary: {
        todayTotal,
        totalAllTime,
        recordedDays,
        averagePerRecordedDay,
      },
      trend,
      perAnimal,
      records,
    });
  } catch (err) {
    return serverError(err);
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireFarmPermission("milk:write");
    if (!auth.ok) return auth.response;
    const body = (await request.json()) as Record<string, unknown>;
    const { data, error } = validateMilkInput(body);
    if (error || !data) return badRequest(error ?? "Invalid milk entry.");

    const outcome = await recordDailyMilkAsync(data, auth.context.farm.id);
    if (outcome.status === "not_found") return notFound(outcome.error);
    if (outcome.status === "conflict") {
      return conflict(
        `A daily milk record of ${outcome.existing.quantityLitres} L already exists for ${outcome.existing.animalName} on ${outcome.existing.recordDate}.`,
        { existingRecord: outcome.existing }
      );
    }
    if (outcome.status === "updated") {
      return ok({ record: outcome.record, updated: true });
    }
    return created({ record: outcome.record, updated: false });
  } catch (err) {
    return serverError(err);
  }
}
