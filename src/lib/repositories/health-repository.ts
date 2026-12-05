import { getAppDatabase } from "../db/async-database.ts";
import type { HealthCategory, HealthRecord } from "../../types/animal.ts";

interface HealthRow {
  id: number;
  farm_id: string;
  animal_id: number;
  animal_name: string;
  animal_tag: string;
  animal_species: HealthRecord["animalSpecies"];
  record_date: string;
  category: HealthCategory;
  title: string;
  description: string;
  is_serious: number;
  vet_name: string | null;
  created_at: string;
}

function mapHealth(row: HealthRow): HealthRecord {
  return {
    id: row.id,
    animalId: row.animal_id,
    animalName: row.animal_name,
    animalTag: row.animal_tag,
    animalSpecies: row.animal_species,
    recordDate: row.record_date,
    category: row.category,
    title: row.title,
    description: row.description,
    isSerious: Boolean(row.is_serious),
    vetName: row.vet_name,
    createdAt: row.created_at,
  };
}

const HEALTH_SELECT = `SELECT h.*, a.name AS animal_name, a.tag_number AS animal_tag,
  a.species AS animal_species
  FROM health_records h
  JOIN animals a ON a.id = h.animal_id AND a.farm_id = h.farm_id`;

export async function listHealthRecordsAsync(
  filters: { animalId?: number; category?: string; search?: string; limit?: number } = {},
  farmId: string
): Promise<HealthRecord[]> {
  const where = ["h.farm_id = ?"];
  const args: (string | number)[] = [farmId];
  if (filters.animalId) {
    where.push("h.animal_id = ?");
    args.push(filters.animalId);
  }
  if (filters.category && filters.category !== "All") {
    where.push("h.category = ?");
    args.push(filters.category);
  }
  if (filters.search?.trim()) {
    const query = `%${filters.search.trim()}%`;
    where.push("(h.title LIKE ? OR h.description LIKE ? OR a.name LIKE ? OR a.tag_number LIKE ?)");
    args.push(query, query, query, query);
  }
  const limit = filters.limit ? Math.max(1, Math.min(500, Math.floor(filters.limit))) : null;
  const rows = await getAppDatabase().queryAll<HealthRow>(
    `${HEALTH_SELECT}
     WHERE ${where.join(" AND ")}
     ORDER BY h.record_date DESC, h.id DESC
     ${limit === null ? "" : "LIMIT ?"}`,
    limit === null ? args : [...args, limit]
  );
  return rows.map(mapHealth);
}

export interface NewHealthRecord {
  animalId: number;
  recordDate: string;
  category: HealthCategory;
  title: string;
  description: string;
  isSerious: boolean;
  vetName: string | null;
}

export async function createHealthRecordAsync(
  input: NewHealthRecord,
  farmId: string
): Promise<HealthRecord | null> {
  return getAppDatabase().transaction(async (transaction) => {
    const animal = await transaction.queryOne<{ id: number }>(
      "SELECT id FROM animals WHERE id = ? AND farm_id = ?",
      [input.animalId, farmId]
    );
    if (!animal) return null;

    const result = await transaction.execute(
      `INSERT INTO health_records
        (animal_id, farm_id, record_date, category, title, description, is_serious, vet_name)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        input.animalId,
        farmId,
        input.recordDate,
        input.category,
        input.title,
        input.description,
        input.isSerious ? 1 : 0,
        input.vetName,
      ]
    );
    if (result.lastInsertRowid === null) {
      throw new Error("Health record was created without a generated record ID.");
    }

    const row = await transaction.queryOne<HealthRow>(
      `${HEALTH_SELECT} WHERE h.id = ? AND h.farm_id = ?`,
      [Number(result.lastInsertRowid), farmId]
    );
    return row ? mapHealth(row) : null;
  });
}

export async function deleteHealthRecordAsync(
  id: number,
  farmId: string
): Promise<boolean> {
  const result = await getAppDatabase().execute(
    "DELETE FROM health_records WHERE id = ? AND farm_id = ?",
    [id, farmId]
  );
  return result.rowsAffected > 0;
}
