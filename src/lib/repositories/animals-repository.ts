import { getAppDatabase } from "@/lib/db/async-database";
import type {
  Animal,
  AnimalSpecies,
  AnimalWithSummary,
} from "@/types/animal";

interface AnimalRow {
  id: number;
  farm_id: string;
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
}

interface AnimalSummaryRow extends AnimalRow {
  latest_milk_litres: number | null;
  latest_milk_date: string | null;
  average_milk_litres: number | null;
  pending_reminders_count: number;
  overdue_reminders_count: number;
  recent_health_count: number;
  latest_health_note: string | null;
  latest_health_category: string | null;
}

function mapAnimal(row: AnimalRow): Animal {
  return {
    id: row.id,
    name: row.name,
    tagNumber: row.tag_number,
    species: row.species,
    breed: row.breed,
    gender: row.gender,
    dateOfBirth: row.date_of_birth,
    ageMonths: row.age_months,
    weightKg: row.weight_kg,
    photoUrl: row.photo_url,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapAnimalSummary(row: AnimalSummaryRow): AnimalWithSummary {
  return {
    ...mapAnimal(row),
    latestMilkLitres: row.latest_milk_litres === null ? null : Number(row.latest_milk_litres),
    latestMilkDate: row.latest_milk_date,
    averageMilkLitres: row.average_milk_litres === null
      ? null
      : Math.round(Number(row.average_milk_litres) * 10) / 10,
    pendingRemindersCount: Number(row.pending_reminders_count ?? 0),
    overdueRemindersCount: Number(row.overdue_reminders_count ?? 0),
    recentHealthCount: Number(row.recent_health_count ?? 0),
    latestHealthNote: row.latest_health_note,
    latestHealthCategory: row.latest_health_category as AnimalWithSummary["latestHealthCategory"],
  };
}

export interface AnimalInput {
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

export type AnimalUpdateInput = Partial<AnimalInput>;

export async function listAnimalsAsync(
  filters: { search?: string; species?: string } = {},
  farmId: string
): Promise<AnimalWithSummary[]> {
  const where = ["a.farm_id = ?"];
  const args: (string | number | null)[] = [farmId];

  if (filters.species && filters.species !== "All") {
    where.push("a.species = ?");
    args.push(filters.species);
  }
  if (filters.search?.trim()) {
    const query = `%${filters.search.trim()}%`;
    where.push("(a.name LIKE ? OR a.tag_number LIKE ? OR a.breed LIKE ?)");
    args.push(query, query, query);
  }

  const rows = await getAppDatabase().queryAll<AnimalSummaryRow>(
    `SELECT a.*,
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
          AND r.status = 'pending' AND r.due_date < date('now')) AS overdue_reminders_count,
       (SELECT COUNT(*) FROM health_records h
        WHERE h.animal_id = a.id AND h.farm_id = a.farm_id) AS recent_health_count,
       (SELECT h.title FROM health_records h
        WHERE h.animal_id = a.id AND h.farm_id = a.farm_id
        ORDER BY h.record_date DESC, h.id DESC LIMIT 1) AS latest_health_note,
       (SELECT h.category FROM health_records h
        WHERE h.animal_id = a.id AND h.farm_id = a.farm_id
        ORDER BY h.record_date DESC, h.id DESC LIMIT 1) AS latest_health_category
     FROM animals a
     WHERE ${where.join(" AND ")}
     ORDER BY a.id ASC`,
    args
  );

  return rows.map(mapAnimalSummary);
}

export async function getAnimalByIdAsync(
  id: number,
  farmId: string
): Promise<Animal | null> {
  const row = await getAppDatabase().queryOne<AnimalRow>(
    "SELECT * FROM animals WHERE id = ? AND farm_id = ?",
    [id, farmId]
  );
  return row ? mapAnimal(row) : null;
}

export async function getAnimalByTagAsync(
  tagNumber: string,
  farmId: string
): Promise<Animal | null> {
  const row = await getAppDatabase().queryOne<AnimalRow>(
    "SELECT * FROM animals WHERE LOWER(tag_number) = LOWER(?) AND farm_id = ?",
    [tagNumber, farmId]
  );
  return row ? mapAnimal(row) : null;
}

export async function createAnimalAsync(
  input: AnimalInput,
  farmId: string
): Promise<Animal> {
  const result = await getAppDatabase().execute(
    `INSERT INTO animals (
      farm_id, name, tag_number, species, breed, gender, date_of_birth,
      age_months, weight_kg, photo_url, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      farmId,
      input.name,
      input.tagNumber,
      input.species,
      input.breed,
      input.gender,
      input.dateOfBirth,
      input.ageMonths,
      input.weightKg,
      input.photoUrl,
      input.notes,
    ]
  );
  if (result.lastInsertRowid === null) {
    throw new Error("Animal was created without a generated record ID.");
  }
  const animal = await getAnimalByIdAsync(Number(result.lastInsertRowid), farmId);
  if (!animal) throw new Error("Created animal could not be loaded.");
  return animal;
}

export async function updateAnimalAsync(
  id: number,
  input: AnimalUpdateInput,
  farmId: string
): Promise<Animal | null> {
  return getAppDatabase().transaction(async (transaction) => {
    const existing = await transaction.queryOne<AnimalRow>(
      "SELECT * FROM animals WHERE id = ? AND farm_id = ?",
      [id, farmId]
    );
    if (!existing) return null;

    const value = <K extends keyof AnimalInput>(
      key: K,
      column: string
    ): AnimalInput[K] => {
      const mapped = mapAnimal(existing);
      const current = ({
        name: mapped.name,
        tagNumber: mapped.tagNumber,
        species: mapped.species,
        breed: mapped.breed,
        gender: mapped.gender,
        dateOfBirth: mapped.dateOfBirth,
        ageMonths: mapped.ageMonths,
        weightKg: mapped.weightKg,
        photoUrl: mapped.photoUrl,
        notes: mapped.notes,
      } as AnimalInput)[key];
      return input[key] !== undefined ? input[key] as AnimalInput[K] : current;
    };

    const params = [
      value("name", "name"),
      value("tagNumber", "tag_number"),
      value("species", "species"),
      value("breed", "breed"),
      value("gender", "gender"),
      value("dateOfBirth", "date_of_birth"),
      value("ageMonths", "age_months"),
      value("weightKg", "weight_kg"),
      value("photoUrl", "photo_url"),
      value("notes", "notes"),
      id,
      farmId,
    ];
    const result = await transaction.execute(
      `UPDATE animals SET
        name = ?, tag_number = ?, species = ?, breed = ?, gender = ?,
        date_of_birth = ?, age_months = ?, weight_kg = ?, photo_url = ?, notes = ?,
        updated_at = datetime('now')
       WHERE id = ? AND farm_id = ?`,
      params
    );
    if (result.rowsAffected !== 1) return null;

    const row = await transaction.queryOne<AnimalRow>(
      "SELECT * FROM animals WHERE id = ? AND farm_id = ?",
      [id, farmId]
    );
    return row ? mapAnimal(row) : null;
  });
}

export async function deleteAnimalAsync(id: number, farmId: string): Promise<boolean> {
  const result = await getAppDatabase().execute(
    "DELETE FROM animals WHERE id = ? AND farm_id = ?",
    [id, farmId]
  );
  return result.rowsAffected > 0;
}
