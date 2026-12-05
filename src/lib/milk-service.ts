import {
  getAnimalById,
  getMilkRecordByAnimalAndDate,
  insertMilkRecord,
  updateMilkRecord,
} from "@/lib/repositories/farm-repository";
import type { MilkRecord } from "@/types/animal";

export type RecordMilkOutcome =
  | { status: "created"; record: MilkRecord }
  | { status: "updated"; record: MilkRecord }
  | { status: "conflict"; existing: MilkRecord }
  | { status: "not_found"; error: string };

export function recordDailyMilk(input: {
  animalId: number;
  recordDate: string;
  quantityLitres: number;
  notes: string | null;
  replaceExisting?: boolean;
  farmId?: string;
}): RecordMilkOutcome {
  const animal = getAnimalById(input.animalId, input.farmId);
  if (!animal) {
    return { status: "not_found", error: "Animal not found." };
  }

  const existing = getMilkRecordByAnimalAndDate(
    input.animalId,
    input.recordDate,
    input.farmId
  );

  if (existing && !input.replaceExisting) {
    return { status: "conflict", existing };
  }

  if (existing && input.replaceExisting) {
    const updated = updateMilkRecord(existing.id, {
      quantityLitres: input.quantityLitres,
      notes: input.notes,
    }, input.farmId);
    return { status: "updated", record: updated! };
  }

  const created = insertMilkRecord({
    animalId: input.animalId,
    recordDate: input.recordDate,
    quantityLitres: input.quantityLitres,
    notes: input.notes,
  }, input.farmId);
  return { status: "created", record: created };
}
