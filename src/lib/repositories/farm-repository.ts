import { getDb } from "@/lib/db";
import {
  formatShortDate,
  getLastNDaysISO,
  getTodayISO,
} from "@/lib/dates";
import { normalizeLanguageCode } from "@/lib/languages";
import type {
  Animal,
  AnimalProfileData,
  AnimalSpecies,
  AnimalWithSummary,
  AssistantFact,
  AssistantResponse,
  PendingAssistantAction,
  DailyMilkPoint,
  DashboardData,
  FarmSettings,
  HealthCategory,
  HealthRecord,
  LanguageCode,
  MilkRecord,
  PerAnimalMilkSummary,
  Reminder,
  ReminderCategory,
  ReminderStatus,
  StoredAssistantTurn,
  TimelineEvent,
} from "@/types/animal";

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
}

interface HealthRow {
  id: number;
  animal_id: number;
  animal_name?: string;
  animal_tag?: string;
  animal_species?: AnimalSpecies;
  record_date: string;
  category: HealthCategory;
  title: string;
  description: string;
  is_serious: number;
  vet_name: string | null;
  created_at: string;
}

interface MilkRow {
  id: number;
  animal_id: number;
  animal_name?: string;
  animal_tag?: string;
  animal_species?: AnimalSpecies;
  record_date: string;
  quantity_litres: number;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

interface ReminderRow {
  id: number;
  animal_id: number;
  animal_name?: string;
  animal_tag?: string;
  animal_species?: AnimalSpecies;
  title: string;
  category: ReminderCategory;
  due_date: string;
  notes: string | null;
  status: ReminderStatus;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

interface SettingsRow {
  farm_name: string;
  farmer_name: string;
  village_location: string;
  default_language: LanguageCode;
  speech_enabled: number;
  updated_at: string;
}

function mapAnimal(r: AnimalRow): Animal {
  return {
    id: r.id,
    name: r.name,
    tagNumber: r.tag_number,
    species: r.species,
    breed: r.breed,
    gender: r.gender,
    dateOfBirth: r.date_of_birth,
    ageMonths: r.age_months,
    weightKg: r.weight_kg,
    photoUrl: r.photo_url,
    notes: r.notes,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function mapHealth(r: HealthRow): HealthRecord {
  return {
    id: r.id,
    animalId: r.animal_id,
    animalName: r.animal_name,
    animalTag: r.animal_tag,
    animalSpecies: r.animal_species,
    recordDate: r.record_date,
    category: r.category,
    title: r.title,
    description: r.description,
    isSerious: Boolean(r.is_serious),
    vetName: r.vet_name,
    createdAt: r.created_at,
  };
}

function mapMilk(r: MilkRow): MilkRecord {
  return {
    id: r.id,
    animalId: r.animal_id,
    animalName: r.animal_name,
    animalTag: r.animal_tag,
    animalSpecies: r.animal_species,
    recordDate: r.record_date,
    quantityLitres: Number(r.quantity_litres),
    notes: r.notes,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function mapReminder(r: ReminderRow): Reminder {
  return {
    id: r.id,
    animalId: r.animal_id,
    animalName: r.animal_name,
    animalTag: r.animal_tag,
    animalSpecies: r.animal_species,
    title: r.title,
    category: r.category,
    dueDate: r.due_date,
    notes: r.notes,
    status: r.status,
    completedAt: r.completed_at,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export function getFarmSettings(farmId?: string): FarmSettings {
  const db = getDb();
  const row = farmId
    ? (db.prepare(
        `SELECT f.name AS farm_name, fp.farmer_name, f.location AS village_location,
                fp.default_language, fp.speech_enabled, fp.updated_at
         FROM farms f JOIN farm_profiles fp ON fp.farm_id = f.id
         WHERE f.id = ?`
      ).get(farmId) as SettingsRow)
    : (db.prepare("SELECT * FROM farm_settings WHERE id = 1").get() as SettingsRow);
  return {
    farmName: row.farm_name,
    farmerName: row.farmer_name,
    villageLocation: row.village_location,
    defaultLanguage: normalizeLanguageCode(row.default_language),
    speechEnabled: Boolean(row.speech_enabled),
    updatedAt: row.updated_at,
  };
}

export function updateFarmSettings(input: {
  farmName: string;
  farmerName: string;
  villageLocation: string;
  defaultLanguage: LanguageCode;
  speechEnabled: boolean;
}, farmId?: string): FarmSettings {
  const db = getDb();
  if (farmId) {
    db.prepare(
      "UPDATE farms SET name = ?, location = ?, updated_at = datetime('now') WHERE id = ?"
    ).run(input.farmName, input.villageLocation, farmId);
    db.prepare(
      `UPDATE farm_profiles
       SET farmer_name = ?, default_language = ?, speech_enabled = ?, updated_at = datetime('now')
       WHERE farm_id = ?`
    ).run(input.farmerName, input.defaultLanguage, input.speechEnabled ? 1 : 0, farmId);
    return getFarmSettings(farmId);
  }

  db.prepare(
    `UPDATE farm_settings
     SET farm_name = ?, farmer_name = ?, village_location = ?, default_language = ?, speech_enabled = ?, updated_at = datetime('now')
     WHERE id = 1`
  ).run(
    input.farmName,
    input.farmerName,
    input.villageLocation,
    input.defaultLanguage,
    input.speechEnabled ? 1 : 0
  );
  return getFarmSettings();
}

export function listAnimals(filters?: {
  search?: string;
  species?: string;
}, farmId?: string): AnimalWithSummary[] {
  const db = getDb();
  const today = getTodayISO();
  const where: string[] = [];
  const params: unknown[] = [];

  if (farmId) {
    where.push("a.farm_id = ?");
    params.push(farmId);
  }

  if (filters?.species && filters.species !== "All") {
    where.push("a.species = ?");
    params.push(filters.species);
  }
  if (filters?.search?.trim()) {
    const q = `%${filters.search.trim()}%`;
    where.push("(a.name LIKE ? OR a.tag_number LIKE ? OR a.breed LIKE ?)");
    params.push(q, q, q);
  }

  const sql = `
    SELECT a.*
    FROM animals a
    ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
    ORDER BY a.id ASC
  `;
  const rows = db.prepare(sql).all(...params) as AnimalRow[];

  const latestMilkStmt = db.prepare(
    `SELECT quantity_litres, record_date FROM milk_records
     WHERE animal_id = ? ORDER BY record_date DESC LIMIT 1`
  );
  const avgMilkStmt = db.prepare(
    `SELECT AVG(quantity_litres) as avg_litres FROM milk_records WHERE animal_id = ?`
  );
  const remCountsStmt = db.prepare(
    `SELECT
       SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) as pending_count,
       SUM(CASE WHEN status = 'pending' AND due_date < ? THEN 1 ELSE 0 END) as overdue_count
     FROM reminders WHERE animal_id = ?`
  );
  const healthCountStmt = db.prepare(
    `SELECT COUNT(*) as count FROM health_records WHERE animal_id = ?`
  );
  const latestHealthStmt = db.prepare(
    `SELECT title, category FROM health_records
     WHERE animal_id = ? ORDER BY record_date DESC, id DESC LIMIT 1`
  );

  return rows.map((row) => {
    const base = mapAnimal(row);
    const lm = latestMilkStmt.get(row.id) as
      | { quantity_litres: number; record_date: string }
      | undefined;
    const avg = avgMilkStmt.get(row.id) as { avg_litres: number | null };
    const rc = remCountsStmt.get(today, row.id) as {
      pending_count: number | null;
      overdue_count: number | null;
    };
    const hc = healthCountStmt.get(row.id) as { count: number };
    const lh = latestHealthStmt.get(row.id) as
      | { title: string; category: HealthCategory }
      | undefined;

    return {
      ...base,
      latestMilkLitres: lm ? Number(lm.quantity_litres) : null,
      latestMilkDate: lm ? lm.record_date : null,
      averageMilkLitres:
        avg.avg_litres !== null ? Math.round(avg.avg_litres * 10) / 10 : null,
      pendingRemindersCount: rc.pending_count ?? 0,
      overdueRemindersCount: rc.overdue_count ?? 0,
      recentHealthCount: hc.count,
      latestHealthNote: lh ? lh.title : null,
      latestHealthCategory: lh ? lh.category : null,
    };
  });
}

export function getAnimalById(id: number, farmId?: string): Animal | null {
  const db = getDb();
  const row = farmId
    ? (db.prepare("SELECT * FROM animals WHERE id = ? AND farm_id = ?").get(id, farmId) as AnimalRow | undefined)
    : (db.prepare("SELECT * FROM animals WHERE id = ?").get(id) as AnimalRow | undefined);
  return row ? mapAnimal(row) : null;
}

export function getAnimalByTag(tagNumber: string, farmId?: string): Animal | null {
  const db = getDb();
  const row = farmId
    ? (db.prepare("SELECT * FROM animals WHERE LOWER(tag_number) = LOWER(?) AND farm_id = ?").get(tagNumber, farmId) as AnimalRow | undefined)
    : (db.prepare("SELECT * FROM animals WHERE LOWER(tag_number) = LOWER(?)").get(tagNumber) as AnimalRow | undefined);
  return row ? mapAnimal(row) : null;
}

export function createAnimal(input: {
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
}, farmId?: string): Animal {
  const db = getDb();
  const result = db
    .prepare(
      `INSERT INTO animals (
        name, tag_number, species, breed, gender, date_of_birth, age_months, weight_kg, photo_url, notes, farm_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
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
      farmId ?? null
    );
  return getAnimalById(Number(result.lastInsertRowid), farmId)!;
}

export function updateAnimal(
  id: number,
  input: Partial<{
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
  }>,
  farmId?: string
): Animal | null {
  const existing = getAnimalById(id, farmId);
  if (!existing) return null;
  const db = getDb();
  const sql = `UPDATE animals
     SET name = ?, tag_number = ?, species = ?, breed = ?, gender = ?,
         date_of_birth = ?, age_months = ?, weight_kg = ?, photo_url = ?, notes = ?,
         updated_at = datetime('now')
     WHERE id = ?${farmId ? " AND farm_id = ?" : ""}`;
  const params: unknown[] = [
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
  ];
  if (farmId) params.push(farmId);
  db.prepare(sql).run(...params);
  return getAnimalById(id, farmId);
}

export function deleteAnimal(id: number, farmId?: string): boolean {
  const db = getDb();
  const result = farmId
    ? db.prepare("DELETE FROM animals WHERE id = ? AND farm_id = ?").run(id, farmId)
    : db.prepare("DELETE FROM animals WHERE id = ?").run(id);
  return result.changes > 0;
}

export function listHealthRecords(filters?: {
  animalId?: number;
  category?: string;
  search?: string;
  limit?: number;
}, farmId?: string): HealthRecord[] {
  const db = getDb();
  const where: string[] = [];
  const params: unknown[] = [];

  if (farmId) {
    where.push("(h.farm_id = ? OR (h.farm_id IS NULL AND a.farm_id = ?))");
    params.push(farmId, farmId);
  }
  if (filters?.animalId) {
    where.push("h.animal_id = ?");
    params.push(filters.animalId);
  }
  if (filters?.category && filters.category !== "All") {
    where.push("h.category = ?");
    params.push(filters.category);
  }
  if (filters?.search?.trim()) {
    const q = `%${filters.search.trim()}%`;
    where.push(
      "(h.title LIKE ? OR h.description LIKE ? OR a.name LIKE ? OR a.tag_number LIKE ?)"
    );
    params.push(q, q, q, q);
  }

  const limitClause = filters?.limit ? `LIMIT ${Math.max(1, filters.limit)}` : "";
  const rows = db
    .prepare(
      `SELECT h.*, a.name as animal_name, a.tag_number as animal_tag, a.species as animal_species
       FROM health_records h
       JOIN animals a ON a.id = h.animal_id
       ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
       ORDER BY h.record_date DESC, h.id DESC
       ${limitClause}`
    )
    .all(...params) as HealthRow[];

  return rows.map(mapHealth);
}

export function createHealthRecord(input: {
  animalId: number;
  recordDate: string;
  category: HealthCategory;
  title: string;
  description: string;
  isSerious: boolean;
  vetName: string | null;
}, farmId?: string): HealthRecord {
  const db = getDb();
  const res = db
    .prepare(
      `INSERT INTO health_records (animal_id, record_date, category, title, description, is_serious, vet_name, farm_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      input.animalId,
      input.recordDate,
      input.category,
      input.title,
      input.description,
      input.isSerious ? 1 : 0,
      input.vetName,
      farmId ?? null
    );
  const row = db
    .prepare(
      `SELECT h.*, a.name as animal_name, a.tag_number as animal_tag, a.species as animal_species
       FROM health_records h JOIN animals a ON a.id = h.animal_id WHERE h.id = ?`
    )
    .get(Number(res.lastInsertRowid)) as HealthRow;
  return mapHealth(row);
}

export function deleteHealthRecord(id: number, farmId?: string): boolean {
  const db = getDb();
  const sql = `DELETE FROM health_records WHERE id = ?${farmId ? " AND (farm_id = ? OR (farm_id IS NULL AND EXISTS (SELECT 1 FROM animals a WHERE a.id = health_records.animal_id AND a.farm_id = ?)))" : ""}`;
  const result = db.prepare(sql).run(...(farmId ? [id, farmId, farmId] : [id]));
  return result.changes > 0;
}

export function listMilkRecords(filters?: {
  animalId?: number;
  days?: number;
  limit?: number;
}, farmId?: string): MilkRecord[] {
  const db = getDb();
  const where: string[] = [];
  const params: unknown[] = [];

  if (farmId) {
    where.push("(m.farm_id = ? OR (m.farm_id IS NULL AND a.farm_id = ?))");
    params.push(farmId, farmId);
  }
  if (filters?.animalId) {
    where.push("m.animal_id = ?");
    params.push(filters.animalId);
  }
  if (filters?.days && filters.days > 0) {
    const dates = getLastNDaysISO(filters.days);
    where.push("m.record_date >= ?");
    params.push(dates[0]);
  }

  const limitClause = filters?.limit ? `LIMIT ${Math.max(1, filters.limit)}` : "";
  const rows = db
    .prepare(
      `SELECT m.*, a.name as animal_name, a.tag_number as animal_tag, a.species as animal_species
       FROM milk_records m
       JOIN animals a ON a.id = m.animal_id
       ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
       ORDER BY m.record_date DESC, m.id DESC
       ${limitClause}`
    )
    .all(...params) as MilkRow[];

  return rows.map(mapMilk);
}

export function getMilkRecordByAnimalAndDate(
  animalId: number,
  recordDate: string,
  farmId?: string
): MilkRecord | null {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT m.*, a.name as animal_name, a.tag_number as animal_tag, a.species as animal_species
       FROM milk_records m JOIN animals a ON a.id = m.animal_id
       WHERE m.animal_id = ? AND m.record_date = ?
       ${farmId ? "AND (m.farm_id = ? OR (m.farm_id IS NULL AND a.farm_id = ?))" : ""}`
    )
    .get(...(farmId ? [animalId, recordDate, farmId, farmId] : [animalId, recordDate])) as MilkRow | undefined;
  return row ? mapMilk(row) : null;
}

export function getMilkRecordById(id: number, farmId?: string): MilkRecord | null {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT m.*, a.name as animal_name, a.tag_number as animal_tag, a.species as animal_species
       FROM milk_records m JOIN animals a ON a.id = m.animal_id
       WHERE m.id = ?
       ${farmId ? "AND (m.farm_id = ? OR (m.farm_id IS NULL AND a.farm_id = ?))" : ""}`
    )
    .get(...(farmId ? [id, farmId, farmId] : [id])) as MilkRow | undefined;
  return row ? mapMilk(row) : null;
}

export function insertMilkRecord(input: {
  animalId: number;
  recordDate: string;
  quantityLitres: number;
  notes: string | null;
}, farmId?: string): MilkRecord {
  const db = getDb();
  const res = db
    .prepare(
      `INSERT INTO milk_records (animal_id, record_date, quantity_litres, notes, farm_id)
       VALUES (?, ?, ?, ?, ?)`
    )
    .run(input.animalId, input.recordDate, input.quantityLitres, input.notes, farmId ?? null);
  return getMilkRecordById(Number(res.lastInsertRowid), farmId)!;
}

export function updateMilkRecord(
  id: number,
  input: { quantityLitres?: number; notes?: string | null; recordDate?: string },
  farmId?: string
): MilkRecord | null {
  const existing = getMilkRecordById(id, farmId);
  if (!existing) return null;
  const db = getDb();
  const sql = `UPDATE milk_records
     SET quantity_litres = ?, notes = ?, record_date = ?, updated_at = datetime('now')
     WHERE id = ?${farmId ? " AND (farm_id = ? OR (farm_id IS NULL AND EXISTS (SELECT 1 FROM animals a WHERE a.id = milk_records.animal_id AND a.farm_id = ?)))" : ""}`;
  const params: unknown[] = [
    input.quantityLitres ?? existing.quantityLitres,
    input.notes !== undefined ? input.notes : existing.notes,
    input.recordDate ?? existing.recordDate,
    id,
  ];
  if (farmId) params.push(farmId, farmId);
  db.prepare(sql).run(...params);
  return getMilkRecordById(id, farmId);
}

export function deleteMilkRecord(id: number, farmId?: string): boolean {
  const db = getDb();
  const sql = `DELETE FROM milk_records WHERE id = ?${farmId ? " AND (farm_id = ? OR (farm_id IS NULL AND EXISTS (SELECT 1 FROM animals a WHERE a.id = milk_records.animal_id AND a.farm_id = ?)))" : ""}`;
  const result = db.prepare(sql).run(...(farmId ? [id, farmId, farmId] : [id]));
  return result.changes > 0;
}

export function getDailyMilkTrend(
  days = 14,
  animalId?: number,
  farmId?: string
): DailyMilkPoint[] {
  const db = getDb();
  const dateList = getLastNDaysISO(days);
  const startDate = dateList[0];

  const trendWhere = ["m.record_date >= ?"];
  const trendParams: unknown[] = [startDate];
  if (animalId) {
    trendWhere.push("m.animal_id = ?");
    trendParams.push(animalId);
  }
  if (farmId) {
    trendWhere.push("(m.farm_id = ? OR (m.farm_id IS NULL AND a.farm_id = ?))");
    trendParams.push(farmId, farmId);
  }
  const rows = db
    .prepare(
      `SELECT m.record_date, SUM(m.quantity_litres) as total, COUNT(*) as entries
       FROM milk_records m
       JOIN animals a ON a.id = m.animal_id
       WHERE ${trendWhere.join(" AND ")}
       GROUP BY m.record_date`
    )
    .all(...trendParams) as Array<{ record_date: string; total: number; entries: number }>;

  const byDate = new Map(rows.map((r) => [r.record_date, r]));
  return dateList.map((date) => {
    const found = byDate.get(date);
    return {
      date,
      label: formatShortDate(date),
      totalLitres: found ? Math.round(found.total * 100) / 100 : 0,
      entriesCount: found ? found.entries : 0,
    };
  });
}

export function getPerAnimalMilkSummary(farmId?: string): PerAnimalMilkSummary[] {
  const db = getDb();
  const animals = db
    .prepare(`SELECT id, name, tag_number, species, breed FROM animals
      ${farmId ? "WHERE farm_id = ?" : ""}
      ORDER BY id ASC`)
    .all(...(farmId ? [farmId] : [])) as Array<{
    id: number;
    name: string;
    tag_number: string;
    species: AnimalSpecies;
    breed: string;
  }>;

  const statsStmt = db.prepare(
    `SELECT SUM(quantity_litres) as total, COUNT(*) as days, AVG(quantity_litres) as avg
     FROM milk_records WHERE animal_id = ?`
  );
  const latestStmt = db.prepare(
    `SELECT quantity_litres, record_date FROM milk_records
     WHERE animal_id = ? ORDER BY record_date DESC LIMIT 1`
  );

  return animals.map((a) => {
    const s = statsStmt.get(a.id) as {
      total: number | null;
      days: number;
      avg: number | null;
    };
    const l = latestStmt.get(a.id) as
      | { quantity_litres: number; record_date: string }
      | undefined;

    return {
      animalId: a.id,
      animalName: a.name,
      tagNumber: a.tag_number,
      species: a.species,
      breed: a.breed,
      totalLitres: s.total ? Math.round(s.total * 100) / 100 : 0,
      recordedDays: s.days,
      averageLitres: s.avg ? Math.round(s.avg * 10) / 10 : 0,
      latestLitres: l ? Number(l.quantity_litres) : null,
      latestDate: l ? l.record_date : null,
    };
  });
}

export function listReminders(filters?: {
  animalId?: number;
  status?: "all" | "pending" | "overdue" | "today" | "upcoming" | "completed";
}, farmId?: string): Reminder[] {
  const db = getDb();
  const today = getTodayISO();
  const where: string[] = [];
  const params: unknown[] = [];

  if (farmId) {
    where.push("(r.farm_id = ? OR (r.farm_id IS NULL AND a.farm_id = ?))");
    params.push(farmId, farmId);
  }
  if (filters?.animalId) {
    where.push("r.animal_id = ?");
    params.push(filters.animalId);
  }
  switch (filters?.status) {
    case "pending":
      where.push("r.status = 'pending'");
      break;
    case "overdue":
      where.push("r.status = 'pending' AND r.due_date < ?");
      params.push(today);
      break;
    case "today":
      where.push("r.status = 'pending' AND r.due_date = ?");
      params.push(today);
      break;
    case "upcoming":
      where.push("r.status = 'pending' AND r.due_date > ?");
      params.push(today);
      break;
    case "completed":
      where.push("r.status = 'completed'");
      break;
    default:
      break;
  }

  const rows = db
    .prepare(
      `SELECT r.*, a.name as animal_name, a.tag_number as animal_tag, a.species as animal_species
       FROM reminders r
       JOIN animals a ON a.id = r.animal_id
       ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
       ORDER BY
         CASE WHEN r.status = 'pending' THEN 0 ELSE 1 END,
         r.due_date ASC,
         r.id DESC`
    )
    .all(...params) as ReminderRow[];

  return rows.map(mapReminder);
}

export function getReminderById(id: number, farmId?: string): Reminder | null {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT r.*, a.name as animal_name, a.tag_number as animal_tag, a.species as animal_species
       FROM reminders r JOIN animals a ON a.id = r.animal_id
       WHERE r.id = ?
       ${farmId ? "AND (r.farm_id = ? OR (r.farm_id IS NULL AND a.farm_id = ?))" : ""}`
    )
    .get(...(farmId ? [id, farmId, farmId] : [id])) as ReminderRow | undefined;
  return row ? mapReminder(row) : null;
}

export function createReminder(input: {
  animalId: number;
  title: string;
  category: ReminderCategory;
  dueDate: string;
  notes: string | null;
}, farmId?: string): Reminder {
  const db = getDb();
  const res = db
    .prepare(
      `INSERT INTO reminders (animal_id, title, category, due_date, notes, status, farm_id)
       VALUES (?, ?, ?, ?, ?, 'pending', ?)`
    )
    .run(input.animalId, input.title, input.category, input.dueDate, input.notes, farmId ?? null);
  return getReminderById(Number(res.lastInsertRowid), farmId)!;
}

export function updateReminder(
  id: number,
  input: Partial<{
    title: string;
    category: ReminderCategory;
    dueDate: string;
    notes: string | null;
    status: ReminderStatus;
  }>,
  farmId?: string
): Reminder | null {
  const existing = getReminderById(id, farmId);
  if (!existing) return null;
  const db = getDb();
  const nextStatus = input.status ?? existing.status;
  const completedAt =
    nextStatus === "completed"
      ? existing.completedAt ?? new Date().toISOString()
      : null;

  const sql = `UPDATE reminders
     SET title = ?, category = ?, due_date = ?, notes = ?, status = ?, completed_at = ?, updated_at = datetime('now')
     WHERE id = ?${farmId ? " AND (farm_id = ? OR (farm_id IS NULL AND EXISTS (SELECT 1 FROM animals a WHERE a.id = reminders.animal_id AND a.farm_id = ?)))" : ""}`;
  const params: unknown[] = [
    input.title ?? existing.title,
    input.category ?? existing.category,
    input.dueDate ?? existing.dueDate,
    input.notes !== undefined ? input.notes : existing.notes,
    nextStatus,
    completedAt,
    id,
  ];
  if (farmId) params.push(farmId, farmId);
  db.prepare(sql).run(...params);
  return getReminderById(id, farmId);
}

export function deleteReminder(id: number, farmId?: string): boolean {
  const db = getDb();
  const sql = `DELETE FROM reminders WHERE id = ?${farmId ? " AND (farm_id = ? OR (farm_id IS NULL AND EXISTS (SELECT 1 FROM animals a WHERE a.id = reminders.animal_id AND a.farm_id = ?)))" : ""}`;
  const result = db.prepare(sql).run(...(farmId ? [id, farmId, farmId] : [id]));
  return result.changes > 0;
}

export function getTimelineEvents(options?: {
  animalId?: number;
  limit?: number;
}, farmId?: string): TimelineEvent[] {
  const health = listHealthRecords({ animalId: options?.animalId }, farmId);
  const milk = listMilkRecords({ animalId: options?.animalId }, farmId);
  const reminders = listReminders({ animalId: options?.animalId }, farmId);

  const events: TimelineEvent[] = [];

  for (const h of health) {
    events.push({
      id: `health-${h.id}`,
      type: "health",
      animalId: h.animalId,
      animalName: h.animalName ?? "Animal",
      animalTag: h.animalTag ?? "",
      date: h.recordDate,
      timestamp: h.createdAt,
      title: h.title,
      description: h.description,
      category: h.category,
      isSerious: h.isSerious,
      sourceId: h.id,
    });
  }

  for (const m of milk) {
    events.push({
      id: `milk-${m.id}`,
      type: "milk",
      animalId: m.animalId,
      animalName: m.animalName ?? "Animal",
      animalTag: m.animalTag ?? "",
      date: m.recordDate,
      timestamp: m.updatedAt || m.createdAt,
      title: `${m.quantityLitres} L milk recorded`,
      description: m.notes || `Daily combined milk yield logged for ${m.animalName ?? "animal"}.`,
      category: "Milk Yield",
      quantityLitres: m.quantityLitres,
      sourceId: m.id,
    });
  }

  for (const r of reminders) {
    events.push({
      id: `rem-created-${r.id}`,
      type: "reminder_created",
      animalId: r.animalId,
      animalName: r.animalName ?? "Animal",
      animalTag: r.animalTag ?? "",
      date: r.dueDate,
      timestamp: r.createdAt,
      title: r.title,
      description: r.notes || `${r.category} scheduled for ${formatShortDate(r.dueDate)}.`,
      category: r.category,
      sourceId: r.id,
    });

    if (r.status === "completed" && r.completedAt) {
      events.push({
        id: `rem-done-${r.id}`,
        type: "reminder_completed",
        animalId: r.animalId,
        animalName: r.animalName ?? "Animal",
        animalTag: r.animalTag ?? "",
        date: r.completedAt.slice(0, 10),
        timestamp: r.completedAt,
        title: `Completed: ${r.title}`,
        description: `${r.category} care task marked complete.`,
        category: r.category,
        sourceId: r.id,
      });
    }
  }

  events.sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    return b.timestamp.localeCompare(a.timestamp);
  });

  if (options?.limit) {
    return events.slice(0, options.limit);
  }
  return events;
}

export function getAnimalProfileData(animalId: number, farmId?: string): AnimalProfileData | null {
  const animal = getAnimalById(animalId, farmId);
  if (!animal) return null;

  const today = getTodayISO();
  const healthRecords = listHealthRecords({ animalId }, farmId);
  const milkRecords = listMilkRecords({ animalId }, farmId);
  const reminders = listReminders({ animalId }, farmId);
  const timeline = getTimelineEvents({ animalId }, farmId);
  const milkTrend14Days = getDailyMilkTrend(14, animalId, farmId);

  const totalMilkLitres =
    Math.round(milkRecords.reduce((s, r) => s + r.quantityLitres, 0) * 100) /
    100;
  const recordedMilkDays = milkRecords.length;
  const averageMilkLitres =
    recordedMilkDays > 0
      ? Math.round((totalMilkLitres / recordedMilkDays) * 10) / 10
      : null;

  const pendingReminders = reminders.filter((r) => r.status === "pending");
  const overdueReminders = pendingReminders.filter((r) => r.dueDate < today);

  return {
    animal,
    stats: {
      totalMilkLitres,
      recordedMilkDays,
      averageMilkLitres,
      latestMilkLitres: milkRecords[0]?.quantityLitres ?? null,
      latestMilkDate: milkRecords[0]?.recordDate ?? null,
      pendingReminders: pendingReminders.length,
      overdueReminders: overdueReminders.length,
      healthRecordsCount: healthRecords.length,
    },
    milkTrend14Days,
    healthRecords,
    milkRecords,
    reminders,
    timeline,
  };
}

export function getDashboardData(farmId?: string): DashboardData {
  const db = getDb();
  const today = getTodayISO();
  const settings = getFarmSettings(farmId);
  const animals = listAnimals(undefined, farmId);

  const speciesMap = new Map<AnimalSpecies, number>();
  for (const a of animals) {
    speciesMap.set(a.species, (speciesMap.get(a.species) ?? 0) + 1);
  }
  const speciesBreakdown = Array.from(speciesMap.entries()).map(
    ([species, count]) => ({ species, count })
  );

  const farmJoin = farmId ? "JOIN animals a ON a.id = m.animal_id" : "";
  const farmFilter = farmId
    ? " AND (m.farm_id = ? OR (m.farm_id IS NULL AND a.farm_id = ?))"
    : "";
  const farmParams = farmId ? [farmId, farmId] : [];
  const todayMilkRow = db
    .prepare(
      `SELECT COALESCE(SUM(m.quantity_litres), 0) as total, COUNT(*) as entries
       FROM milk_records m ${farmJoin}
       WHERE m.record_date = ?${farmFilter}`
    )
    .get(today, ...farmParams) as { total: number; entries: number };

  const dailyTotals = db
    .prepare(
      `SELECT m.record_date, SUM(m.quantity_litres) as total
       FROM milk_records m ${farmJoin}
       ${farmId ? `WHERE (m.farm_id = ? OR (m.farm_id IS NULL AND a.farm_id = ?))` : ""}
       GROUP BY m.record_date`
    )
    .all(...farmParams) as Array<{ record_date: string; total: number }>;

  const totalRecordedMilkDays = dailyTotals.length;
  const recordedDaysAverageMilk =
    totalRecordedMilkDays > 0
      ? Math.round(
          (dailyTotals.reduce((s, r) => s + r.total, 0) /
            totalRecordedMilkDays) *
            10
        ) / 10
      : null;

  const allPendingReminders = listReminders({ status: "pending" }, farmId);
  const overdueReminders = allPendingReminders.filter((r) => r.dueDate < today);
  const dueTodayReminders = allPendingReminders.filter(
    (r) => r.dueDate === today
  );

  const recentHealthRecords = listHealthRecords({ limit: 8 }, farmId);
  const recentHealthAlerts = recentHealthRecords.filter(
    (h) => h.isSerious || h.category === "Symptoms"
  ).length;

  const milkTrend14Days = getDailyMilkTrend(14, undefined, farmId);
  const recentActivity = getTimelineEvents({ limit: 12 }, farmId);

  return {
    today,
    settings,
    totals: {
      totalAnimals: animals.length,
      speciesBreakdown,
      todayMilkLitres: Math.round(todayMilkRow.total * 100) / 100,
      todayMilkEntries: todayMilkRow.entries,
      recordedDaysAverageMilk,
      totalRecordedMilkDays,
      pendingReminders: allPendingReminders.length,
      overdueReminders: overdueReminders.length,
      dueTodayReminders: dueTodayReminders.length,
      recentHealthAlerts,
    },
    milkTrend14Days,
    animals,
    upcomingReminders: allPendingReminders.slice(0, 8),
    recentHealthRecords,
    recentActivity,
  };
}

interface AssistantTurnRow {
  id: number;
  animal_id: number | null;
  user_text: string;
  cleaned_transcript: string | null;
  reply: string;
  language: LanguageCode;
  intent: AssistantResponse["intent"];
  ai_mode: "local-nlu" | "openai" | "gemini";
  facts_json: string;
  safety_notice: string | null;
  action_status: "pending" | "confirmed" | "discarded" | null;
  pending_action_json: string | null;
  created_at: string;
}

export function saveAssistantTurn(input: {
  animalId: number | null;
  userText: string;
  cleanedTranscript: string | null;
  reply: string;
  language: LanguageCode;
  intent: AssistantResponse["intent"];
  aiMode: "local-nlu" | "openai" | "gemini";
  facts: AssistantFact[];
  safetyNotice: string | null;
  actionStatus: "pending" | "confirmed" | "discarded" | null;
  pendingAction: PendingAssistantAction | null;
}, farmId?: string): number {
  const db = getDb();
  const res = db
    .prepare(
      `INSERT INTO assistant_turns (
        animal_id, user_text, cleaned_transcript, reply, language, intent, ai_mode, facts_json, safety_notice, action_status, pending_action_json, farm_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      input.animalId,
      input.userText,
      input.cleanedTranscript,
      input.reply,
      input.language,
      input.intent,
      input.aiMode,
      JSON.stringify(input.facts),
      input.safetyNotice,
      input.actionStatus,
      input.pendingAction ? JSON.stringify(input.pendingAction) : null,
      farmId ?? null
    );
  return Number(res.lastInsertRowid);
}

export function updateAssistantTurn(
  id: number,
  patch: {
    actionStatus?: "pending" | "confirmed" | "discarded" | null;
    reply?: string;
    facts?: AssistantFact[];
    safetyNotice?: string | null;
    animalId?: number | null;
    pendingAction?: PendingAssistantAction | null;
  },
  farmId?: string
): void {
  const db = getDb();
  const row = db
    .prepare(`SELECT * FROM assistant_turns WHERE id = ?${farmId ? " AND farm_id = ?" : ""}`)
    .get(...(farmId ? [id, farmId] : [id])) as AssistantTurnRow | undefined;
  if (!row) return;

  db.prepare(
    `UPDATE assistant_turns
     SET action_status = ?, reply = ?, facts_json = ?, safety_notice = ?, animal_id = ?, pending_action_json = ?
     WHERE id = ?${farmId ? " AND farm_id = ?" : ""}`
  ).run(
    patch.actionStatus !== undefined ? patch.actionStatus : row.action_status,
    patch.reply !== undefined ? patch.reply : row.reply,
    patch.facts !== undefined ? JSON.stringify(patch.facts) : row.facts_json,
    patch.safetyNotice !== undefined ? patch.safetyNotice : row.safety_notice,
    patch.animalId !== undefined ? patch.animalId : row.animal_id,
    patch.pendingAction !== undefined
      ? patch.pendingAction ? JSON.stringify(patch.pendingAction) : null
      : row.pending_action_json,
    id,
    ...(farmId ? [farmId] : [])
  );
}

export function listAssistantTurns(options?: {
  animalId?: number;
  limit?: number;
}, farmId?: string): StoredAssistantTurn[] {
  const db = getDb();
  const limit = Math.min(50, Math.max(1, options?.limit ?? 15));
  const where: string[] = [];
  const params: unknown[] = [];
  if (farmId) {
    where.push("farm_id = ?");
    params.push(farmId);
  }
  if (options?.animalId) {
    where.push("animal_id = ?");
    params.push(options.animalId);
  }
  params.push(limit);
  const rows = db
    .prepare(
      `SELECT * FROM assistant_turns
       ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
       ORDER BY id DESC LIMIT ?`
    )
    .all(...params) as AssistantTurnRow[];

  return rows.map((row) => {
    let facts: AssistantFact[] = [];
    let pendingAction: PendingAssistantAction | null = null;
    try {
      const parsed = JSON.parse(row.facts_json);
      if (Array.isArray(parsed)) facts = parsed as AssistantFact[];
    } catch {
      facts = [];
    }
    try {
      if (row.pending_action_json) {
        pendingAction = JSON.parse(row.pending_action_json) as PendingAssistantAction;
      }
    } catch {
      pendingAction = null;
    }
    return {
      id: row.id,
      animalId: row.animal_id,
      matchedAnimal: row.animal_id ? getAnimalById(row.animal_id, farmId) : null,
      userText: row.user_text,
      cleanedTranscript: row.cleaned_transcript,
      reply: row.reply,
      language: normalizeLanguageCode(row.language),
      intent: row.intent,
      aiMode: row.ai_mode,
      facts,
      safetyNotice: row.safety_notice,
      actionStatus: row.action_status,
      pendingAction: row.action_status === "pending" ? pendingAction : null,
      createdAt: row.created_at,
    };
  });
}

export function clearAssistantTurns(animalId?: number, farmId?: string): void {
  const db = getDb();
  const where: string[] = [];
  const params: unknown[] = [];
  if (farmId) {
    where.push("farm_id = ?");
    params.push(farmId);
  }
  if (animalId) {
    where.push("animal_id = ?");
    params.push(animalId);
  }
  db.prepare(
    `DELETE FROM assistant_turns ${where.length ? `WHERE ${where.join(" AND ")}` : ""}`
  ).run(...params);
}
