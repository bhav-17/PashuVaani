import { getTodayISO } from "../dates.ts";
import { getAppDatabase, type AsyncDatabase } from "../db/async-database.ts";
import type { Animal, AnimalSpecies, AnimalWithSummary } from "../../types/animal.ts";

interface AnimalRow {
  id: number;
  name: string;
  tag_number: string;
  species: AnimalSpecies;
  breed: string;
  gender: Animal["gender"];
  date_of_birth: string | null;
  age_months: number | null;
  weight_kg: number | null;
  photo_url: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  latest_milk_litres: number | null;
  latest_milk_date: string | null;
  average_milk_litres: number | null;
  pending_reminders_count: number | null;
  overdue_reminders_count: number | null;
  recent_health_count: number | null;
  latest_health_note: string | null;
  latest_health_category: AnimalWithSummary["latestHealthCategory"];
}

export interface AsyncAnimalInput {
  name: string;
  tagNumber: string;
  species: AnimalSpecies;
  breed: string;
  gender: Animal["gender"];
  dateOfBirth: string | null;
  ageMonths: number | null;
  weightKg: number | null;
  photoUrl: string | null;
  notes: string | null;
}

function mapAnimal(row: AnimalRow): Animal {
  return {
    id: Number(row.id),
    name: row.name,
    tagNumber: row.tag_number,
    species: row.species,
    breed: row.breed,
    gender: row.gender,
    dateOfBirth: row.date_of_birth,
    ageMonths: row.age_months,
    weightKg: row.weight_kg === null ? null : Number(row.weight_kg),
    photoUrl: row.photo_url,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapAnimalSummary(row: AnimalRow): AnimalWithSummary {
  return {
    ...mapAnimal(row),
    latestMilkLitres: row.latest_milk_litres === null ? null : Number(row.latest_milk_litres),
    latestMilkDate: row.latest_milk_date,
    averageMilkLitres:
      row.average_milk_litres === null
        ? null
        : Math.round(Number(row.average_milk_litres) * 10) / 10,
    pendingRemindersCount: Number(row.pending_reminders_count ?? 0),
    overdueRemindersCount: Number(row.overdue_reminders_count ?? 0),
    recentHealthCount: Number(row.recent_health_count ?? 0),
    latestHealthNote: row.latest_health_note,
    latestHealthCategory: row.latest_health_category,
  };
}

const ANIMAL_SUMMARY_SELECT = `
  SELECT a.*,
    (SELECT m.quantity_litres FROM milk_records m
     WHERE m.animal_id = a.id AND m.farm_id = a.farm_id
     ORDER BY m.record_date DESC, m.id DESC LIMIT 1) AS latest_milk_litres,
    (SELECT m.record_date FROM milk_records m
     WHERE m.animal_id = a.id AND m.farm_id = a.farm_id
     ORDER BY m.record_date DESC, m.id DESC LIMIT 1) AS latest_milk_date,
    (SELECT AVG(m.quantity_litres) FROM milk_records m
     WHERE m.animal_id = a.id AND m.farm_id = a.farm_id) AS average_milk_litres,
    (SELECT COUNT(*) FROM reminders r
     WHERE r.animal_id = a.id AND r.farm_id = a.farm_id AND r.status = 'pending') AS pending_reminders_count,
    (SELECT COUNT(*) FROM reminders r
     WHERE r.animal_id = a.id AND r.farm_id = a.farm_id
       AND r.status = 'pending' AND r.due_date < ?) AS overdue_reminders_count,
    (SELECT COUNT(*) FROM health_records h
     WHERE h.animal_id = a.id AND h.farm_id = a.farm_id) AS recent_health_count,
    (SELECT h.title FROM health_records h
     WHERE h.animal_id = a.id AND h.farm_id = a.farm_id
     ORDER BY h.record_date DESC, h.id DESC LIMIT 1) AS latest_health_note,
    (SELECT h.category FROM health_records h
     WHERE h.animal_id = a.id AND h.farm_id = a.farm_id
     ORDER BY h.record_date DESC, h.id DESC LIMIT 1) AS latest_health_category
  FROM animals a
`;

export async function listAnimalsAsync(
  filters: { search?: string; species?: string } = {},
  farmId: string,
  database: AsyncDatabase = getAppDatabase()
): Promise<AnimalWithSummary[]> {
  const where = ["a.farm_id = ?"];
  const params: Array<string | number> = [getTodayISO(), farmId];
  if (filters.species && filters.species !== "All") {
    where.push("a.species = ?");
    params.push(filters.species);
  }
  if (filters.search?.trim()) {
    const query = `%${filters.search.trim()}%`;
    where.push("(a.name LIKE ? OR a.tag_number LIKE ? OR a.breed LIKE ?)");
    params.push(query, query, query);
  }
  const rows = await database.queryAll<AnimalRow>(
    `${ANIMAL_SUMMARY_SELECT} WHERE ${where.join(" AND ")} ORDER BY a.id ASC`,
    params
  );
  return rows.map(mapAnimalSummary);
}

export async function getAnimalByIdAsync(
  id: number,
  farmId: string,
  database: AsyncDatabase = getAppDatabase()
): Promise<Animal | null> {
  const row = await database.queryOne<AnimalRow>(
    "SELECT * FROM animals WHERE id = ? AND farm_id = ? LIMIT 1",
    [id, farmId]
  );
  return row ? mapAnimal(row) : null;
}

export async function getAnimalByTagAsync(
  tagNumber: string,
  farmId: string,
  database: AsyncDatabase = getAppDatabase()
): Promise<Animal | null> {
  const row = await database.queryOne<AnimalRow>(
    "SELECT * FROM animals WHERE LOWER(tag_number) = LOWER(?) AND farm_id = ? LIMIT 1",
    [tagNumber, farmId]
  );
  return row ? mapAnimal(row) : null;
}

export async function createAnimalAsync(
  input: AsyncAnimalInput,
  farmId: string,
  database: AsyncDatabase = getAppDatabase()
): Promise<Animal> {
  const result = await database.execute(
    `INSERT INTO animals (
      name, tag_number, species, breed, gender, date_of_birth, age_months,
      weight_kg, photo_url, notes, farm_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      input.name, input.tagNumber, input.species, input.breed, input.gender,
      input.dateOfBirth, input.ageMonths, input.weightKg, input.photoUrl,
      input.notes, farmId,
    ]
  );
  const id = Number(result.lastInsertRowid);
  if (!Number.isSafeInteger(id) || id <= 0) {
    const created = await getAnimalByTagAsync(input.tagNumber, farmId, database);
    if (!created) throw new Error("Animal was inserted but could not be retrieved.");
    return created;
  }
  const created = await getAnimalByIdAsync(id, farmId, database);
  if (!created) throw new Error("Animal was inserted but could not be retrieved.");
  return created;
}

export async function updateAnimalAsync(
  id: number,
  input: Partial<AsyncAnimalInput>,
  farmId: string,
  database: AsyncDatabase = getAppDatabase()
): Promise<Animal | null> {
  return database.transaction(async (transaction) => {
    const existing = await getAnimalByIdAsync(id, farmId, transaction);
    if (!existing) return null;
    await transaction.execute(
      `UPDATE animals SET
        name = ?, tag_number = ?, species = ?, breed = ?, gender = ?,
        date_of_birth = ?, age_months = ?, weight_kg = ?, photo_url = ?,
        notes = ?, updated_at = datetime('now')
       WHERE id = ? AND farm_id = ?`,
      [
        input.name ?? existing.name,
        input.tagNumber ?? existing.tagNumber,
        input.species ?? existing.species,
        input.breed ?? existing.breed,
        input.gender ?? existing.gender,
        input.dateOfBirth !== undefined ? input.dateOfBirth : existing.dateOfBirth,
        input.ageMonths !== undefined ? input.ageMonths : existing.ageMonths,
        input.weightKg !== undefined ? input.weightKg : existing.weightKg,
        input.photoUrl !== undefined ? input.photoUrl : existing.photoUrl,
        input.notes !== undefined ? input.notes : existing.notes,
        id,
        farmId,
      ]
    );
    return getAnimalByIdAsync(id, farmId, transaction);
  });
}

export async function deleteAnimalAsync(
  id: number,
  farmId: string,
  database: AsyncDatabase = getAppDatabase()
): Promise<boolean> {
  const result = await database.execute(
    "DELETE FROM animals WHERE id = ? AND farm_id = ?",
    [id, farmId]
  );
  return result.rowsAffected > 0;
}
