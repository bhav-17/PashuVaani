import { getAppDatabase } from "../db/async-database.ts";
import { formatShortDate, getLastNDaysISO } from "../dates.ts";
import type {
  AnimalSpecies,
  DailyMilkPoint,
  MilkRecord,
  PerAnimalMilkSummary,
} from "../../types/animal.ts";

interface MilkRow {
  id: number;
  farm_id: string;
  animal_id: number;
  animal_name: string;
  animal_tag: string;
  animal_species: AnimalSpecies;
  record_date: string;
  quantity_litres: number;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

function mapMilk(row: MilkRow): MilkRecord {
  return {
    id: row.id,
    animalId: row.animal_id,
    animalName: row.animal_name,
    animalTag: row.animal_tag,
    animalSpecies: row.animal_species,
    recordDate: row.record_date,
    quantityLitres: Number(row.quantity_litres),
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const MILK_SELECT = `SELECT m.*, a.name AS animal_name, a.tag_number AS animal_tag,
  a.species AS animal_species
  FROM milk_records m
  JOIN animals a ON a.id = m.animal_id AND a.farm_id = m.farm_id`;

export async function listMilkRecordsAsync(
  filters: { animalId?: number; days?: number; limit?: number } = {},
  farmId: string
): Promise<MilkRecord[]> {
  const where = ["m.farm_id = ?"];
  const args: (string | number)[] = [farmId];
  if (filters.animalId) {
    where.push("m.animal_id = ?");
    args.push(filters.animalId);
  }
  if (filters.days && filters.days > 0) {
    where.push("m.record_date >= ?");
    args.push(getLastNDaysISO(filters.days)[0]);
  }
  const limit = filters.limit ? Math.max(1, Math.min(1000, Math.floor(filters.limit))) : null;
  const rows = await getAppDatabase().queryAll<MilkRow>(
    `${MILK_SELECT}
     WHERE ${where.join(" AND ")}
     ORDER BY m.record_date DESC, m.id DESC
     ${limit === null ? "" : "LIMIT ?"}`,
    limit === null ? args : [...args, limit]
  );
  return rows.map(mapMilk);
}

export async function getMilkRecordByAnimalAndDateAsync(
  animalId: number,
  recordDate: string,
  farmId: string
): Promise<MilkRecord | null> {
  const row = await getAppDatabase().queryOne<MilkRow>(
    `${MILK_SELECT}
     WHERE m.animal_id = ? AND m.record_date = ? AND m.farm_id = ?
     LIMIT 1`,
    [animalId, recordDate, farmId]
  );
  return row ? mapMilk(row) : null;
}

export async function getMilkRecordByIdAsync(
  id: number,
  farmId: string
): Promise<MilkRecord | null> {
  const row = await getAppDatabase().queryOne<MilkRow>(
    `${MILK_SELECT} WHERE m.id = ? AND m.farm_id = ? LIMIT 1`,
    [id, farmId]
  );
  return row ? mapMilk(row) : null;
}

export interface RecordMilkInput {
  animalId: number;
  recordDate: string;
  quantityLitres: number;
  notes: string | null;
  replaceExisting?: boolean;
}

export type RecordMilkOutcome =
  | { status: "created"; record: MilkRecord }
  | { status: "updated"; record: MilkRecord }
  | { status: "conflict"; existing: MilkRecord }
  | { status: "not_found"; error: string };

export async function recordDailyMilkAsync(
  input: RecordMilkInput,
  farmId: string
): Promise<RecordMilkOutcome> {
  return getAppDatabase().transaction(async (transaction) => {
    const animal = await transaction.queryOne<{ id: number }>(
      "SELECT id FROM animals WHERE id = ? AND farm_id = ?",
      [input.animalId, farmId]
    );
    if (!animal) return { status: "not_found" as const, error: "Animal not found." };

    const existingRow = await transaction.queryOne<MilkRow>(
      `${MILK_SELECT}
       WHERE m.animal_id = ? AND m.record_date = ? AND m.farm_id = ?
       LIMIT 1`,
      [input.animalId, input.recordDate, farmId]
    );

    if (existingRow && !input.replaceExisting) {
      return { status: "conflict" as const, existing: mapMilk(existingRow) };
    }

    if (existingRow) {
      await transaction.execute(
        `UPDATE milk_records
         SET quantity_litres = ?, notes = ?, updated_at = datetime('now')
         WHERE id = ? AND farm_id = ?`,
        [input.quantityLitres, input.notes, existingRow.id, farmId]
      );
      const row = await transaction.queryOne<MilkRow>(
        `${MILK_SELECT} WHERE m.id = ? AND m.farm_id = ?`,
        [existingRow.id, farmId]
      );
      if (!row) throw new Error("Updated milk record could not be loaded.");
      return { status: "updated" as const, record: mapMilk(row) };
    }

    const inserted = await transaction.execute(
      `INSERT INTO milk_records
        (animal_id, farm_id, record_date, quantity_litres, notes)
       VALUES (?, ?, ?, ?, ?)`,
      [input.animalId, farmId, input.recordDate, input.quantityLitres, input.notes]
    );
    if (inserted.lastInsertRowid === null) {
      throw new Error("Milk record was created without a generated record ID.");
    }
    const row = await transaction.queryOne<MilkRow>(
      `${MILK_SELECT} WHERE m.id = ? AND m.farm_id = ?`,
      [Number(inserted.lastInsertRowid), farmId]
    );
    if (!row) throw new Error("Created milk record could not be loaded.");
    return { status: "created" as const, record: mapMilk(row) };
  });
}

export async function updateMilkRecordAsync(
  id: number,
  input: { quantityLitres?: number; notes?: string | null; recordDate?: string },
  farmId: string
): Promise<MilkRecord | null> {
  return getAppDatabase().transaction(async (transaction) => {
    const existing = await transaction.queryOne<MilkRow>(
      `${MILK_SELECT} WHERE m.id = ? AND m.farm_id = ?`,
      [id, farmId]
    );
    if (!existing) return null;

    await transaction.execute(
      `UPDATE milk_records
       SET quantity_litres = ?, notes = ?, record_date = ?, updated_at = datetime('now')
       WHERE id = ? AND farm_id = ?`,
      [
        input.quantityLitres ?? existing.quantity_litres,
        input.notes !== undefined ? input.notes : existing.notes,
        input.recordDate ?? existing.record_date,
        id,
        farmId,
      ]
    );
    const row = await transaction.queryOne<MilkRow>(
      `${MILK_SELECT} WHERE m.id = ? AND m.farm_id = ?`,
      [id, farmId]
    );
    return row ? mapMilk(row) : null;
  });
}

export async function deleteMilkRecordAsync(id: number, farmId: string): Promise<boolean> {
  const result = await getAppDatabase().execute(
    "DELETE FROM milk_records WHERE id = ? AND farm_id = ?",
    [id, farmId]
  );
  return result.rowsAffected > 0;
}

export async function getDailyMilkTrendAsync(
  days = 14,
  animalId: number | undefined,
  farmId: string
): Promise<DailyMilkPoint[]> {
  const dates = getLastNDaysISO(days);
  const where = ["m.farm_id = ?", "m.record_date >= ?"];
  const args: (string | number)[] = [farmId, dates[0]];
  if (animalId) {
    where.push("m.animal_id = ?");
    args.push(animalId);
  }
  const rows = await getAppDatabase().queryAll<{
    record_date: string;
    total: number;
    entries: number;
  }>(
    `SELECT m.record_date, SUM(m.quantity_litres) AS total, COUNT(*) AS entries
     FROM milk_records m
     WHERE ${where.join(" AND ")}
     GROUP BY m.record_date`,
    args
  );
  const byDate = new Map(rows.map((row) => [row.record_date, row]));
  return dates.map((date) => {
    const row = byDate.get(date);
    return {
      date,
      label: formatShortDate(date),
      totalLitres: row ? Math.round(Number(row.total) * 100) / 100 : 0,
      entriesCount: row ? Number(row.entries) : 0,
    };
  });
}

export async function getPerAnimalMilkSummaryAsync(
  farmId: string
): Promise<PerAnimalMilkSummary[]> {
  const rows = await getAppDatabase().queryAll<{
    id: number;
    name: string;
    tag_number: string;
    species: AnimalSpecies;
    breed: string;
    total_litres: number | null;
    recorded_days: number;
    average_litres: number | null;
    latest_litres: number | null;
    latest_date: string | null;
  }>(
    `SELECT a.id, a.name, a.tag_number, a.species, a.breed,
       (SELECT SUM(m.quantity_litres) FROM milk_records m
        WHERE m.animal_id = a.id AND m.farm_id = a.farm_id) AS total_litres,
       (SELECT COUNT(*) FROM milk_records m
        WHERE m.animal_id = a.id AND m.farm_id = a.farm_id) AS recorded_days,
       (SELECT AVG(m.quantity_litres) FROM milk_records m
        WHERE m.animal_id = a.id AND m.farm_id = a.farm_id) AS average_litres,
       (SELECT m.quantity_litres FROM milk_records m
        WHERE m.animal_id = a.id AND m.farm_id = a.farm_id
        ORDER BY m.record_date DESC, m.id DESC LIMIT 1) AS latest_litres,
       (SELECT m.record_date FROM milk_records m
        WHERE m.animal_id = a.id AND m.farm_id = a.farm_id
        ORDER BY m.record_date DESC, m.id DESC LIMIT 1) AS latest_date
     FROM animals a
     WHERE a.farm_id = ?
     ORDER BY a.id ASC`,
    [farmId]
  );

  return rows.map((row) => ({
    animalId: row.id,
    animalName: row.name,
    tagNumber: row.tag_number,
    species: row.species,
    breed: row.breed,
    totalLitres: row.total_litres ? Math.round(Number(row.total_litres) * 100) / 100 : 0,
    recordedDays: Number(row.recorded_days),
    averageLitres: row.average_litres ? Math.round(Number(row.average_litres) * 10) / 10 : 0,
    latestLitres: row.latest_litres === null ? null : Number(row.latest_litres),
    latestDate: row.latest_date,
  }));
}
