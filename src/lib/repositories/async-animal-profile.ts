import { formatShortDate, getLastNDaysISO, getTodayISO } from "../dates.ts";
import { getAppDatabase, type AsyncDatabase } from "../db/async-database.ts";
import type {
  Animal,
  AnimalProfileData,
  AnimalSpecies,
  DailyMilkPoint,
  HealthRecord,
  MilkRecord,
  Reminder,
  TimelineEvent,
} from "../../types/animal.ts";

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
  animal_name: string;
  animal_tag: string;
  animal_species: AnimalSpecies;
  record_date: string;
  category: HealthRecord["category"];
  title: string;
  description: string;
  is_serious: number;
  vet_name: string | null;
  created_at: string;
}

interface MilkRow {
  id: number;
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

interface ReminderRow {
  id: number;
  animal_id: number;
  animal_name: string;
  animal_tag: string;
  animal_species: AnimalSpecies;
  title: string;
  category: Reminder["category"];
  due_date: string;
  notes: string | null;
  status: Reminder["status"];
  completed_at: string | null;
  created_at: string;
  updated_at: string;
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

function mapHealth(row: HealthRow): HealthRecord {
  return {
    id: Number(row.id),
    animalId: Number(row.animal_id),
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

function mapMilk(row: MilkRow): MilkRecord {
  return {
    id: Number(row.id),
    animalId: Number(row.animal_id),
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

function mapReminder(row: ReminderRow): Reminder {
  return {
    id: Number(row.id),
    animalId: Number(row.animal_id),
    animalName: row.animal_name,
    animalTag: row.animal_tag,
    animalSpecies: row.animal_species,
    title: row.title,
    category: row.category,
    dueDate: row.due_date,
    notes: row.notes,
    status: row.status,
    completedAt: row.completed_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function buildTimeline(
  health: HealthRecord[],
  milk: MilkRecord[],
  reminders: Reminder[]
): TimelineEvent[] {
  const events: TimelineEvent[] = [];
  for (const record of health) {
    events.push({
      id: `health-${record.id}`,
      type: "health",
      animalId: record.animalId,
      animalName: record.animalName ?? "Animal",
      animalTag: record.animalTag ?? "",
      date: record.recordDate,
      timestamp: record.createdAt,
      title: record.title,
      description: record.description,
      category: record.category,
      isSerious: record.isSerious,
      sourceId: record.id,
    });
  }
  for (const record of milk) {
    events.push({
      id: `milk-${record.id}`,
      type: "milk",
      animalId: record.animalId,
      animalName: record.animalName ?? "Animal",
      animalTag: record.animalTag ?? "",
      date: record.recordDate,
      timestamp: record.updatedAt || record.createdAt,
      title: `${record.quantityLitres} L milk recorded`,
      description: record.notes || `Daily combined milk yield logged for ${record.animalName ?? "animal"}.`,
      category: "Milk Yield",
      quantityLitres: record.quantityLitres,
      sourceId: record.id,
    });
  }
  for (const reminder of reminders) {
    events.push({
      id: `rem-created-${reminder.id}`,
      type: "reminder_created",
      animalId: reminder.animalId,
      animalName: reminder.animalName ?? "Animal",
      animalTag: reminder.animalTag ?? "",
      date: reminder.dueDate,
      timestamp: reminder.createdAt,
      title: reminder.title,
      description: reminder.notes || `${reminder.category} scheduled for ${formatShortDate(reminder.dueDate)}.`,
      category: reminder.category,
      sourceId: reminder.id,
    });
    if (reminder.status === "completed" && reminder.completedAt) {
      events.push({
        id: `rem-done-${reminder.id}`,
        type: "reminder_completed",
        animalId: reminder.animalId,
        animalName: reminder.animalName ?? "Animal",
        animalTag: reminder.animalTag ?? "",
        date: reminder.completedAt.slice(0, 10),
        timestamp: reminder.completedAt,
        title: `Completed: ${reminder.title}`,
        description: `${reminder.category} care task marked complete.`,
        category: reminder.category,
        sourceId: reminder.id,
      });
    }
  }
  return events.sort((a, b) =>
    a.date !== b.date
      ? b.date.localeCompare(a.date)
      : b.timestamp.localeCompare(a.timestamp)
  );
}

async function getMilkTrend(
  animalId: number,
  farmId: string,
  database: AsyncDatabase
): Promise<DailyMilkPoint[]> {
  const dates = getLastNDaysISO(14);
  const rows = await database.queryAll<{
    record_date: string;
    total: number;
    entries: number;
  }>(
    `SELECT record_date, SUM(quantity_litres) AS total, COUNT(*) AS entries
     FROM milk_records
     WHERE farm_id = ? AND animal_id = ? AND record_date >= ?
     GROUP BY record_date`,
    [farmId, animalId, dates[0]]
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

export async function getAnimalProfileDataAsync(
  animalId: number,
  farmId: string,
  database: AsyncDatabase = getAppDatabase()
): Promise<AnimalProfileData | null> {
  const animalRow = await database.queryOne<AnimalRow>(
    "SELECT * FROM animals WHERE id = ? AND farm_id = ? LIMIT 1",
    [animalId, farmId]
  );
  if (!animalRow) return null;

  const join = "JOIN animals a ON a.id = h.animal_id";
  const [healthRows, milkRows, reminderRows] = await Promise.all([
    database.queryAll<HealthRow>(
      `SELECT h.*, a.name AS animal_name, a.tag_number AS animal_tag, a.species AS animal_species
       FROM health_records h ${join}
       WHERE h.farm_id = ? AND h.animal_id = ?
       ORDER BY h.record_date DESC, h.id DESC`,
      [farmId, animalId]
    ),
    database.queryAll<MilkRow>(
      `SELECT m.*, a.name AS animal_name, a.tag_number AS animal_tag, a.species AS animal_species
       FROM milk_records m JOIN animals a ON a.id = m.animal_id
       WHERE m.farm_id = ? AND m.animal_id = ?
       ORDER BY m.record_date DESC, m.id DESC`,
      [farmId, animalId]
    ),
    database.queryAll<ReminderRow>(
      `SELECT r.*, a.name AS animal_name, a.tag_number AS animal_tag, a.species AS animal_species
       FROM reminders r JOIN animals a ON a.id = r.animal_id
       WHERE r.farm_id = ? AND r.animal_id = ?
       ORDER BY CASE WHEN r.status = 'pending' THEN 0 ELSE 1 END, r.due_date ASC, r.id DESC`,
      [farmId, animalId]
    ),
  ]);
  const healthRecords = healthRows.map(mapHealth);
  const milkRecords = milkRows.map(mapMilk);
  const reminders = reminderRows.map(mapReminder);
  const today = getTodayISO();
  const pendingReminders = reminders.filter((reminder) => reminder.status === "pending");
  const overdueReminders = pendingReminders.filter((reminder) => reminder.dueDate < today);
  const totalMilkLitres = Math.round(
    milkRecords.reduce((sum, record) => sum + record.quantityLitres, 0) * 100
  ) / 100;
  const recordedMilkDays = milkRecords.length;
  const timeline = buildTimeline(healthRecords, milkRecords, reminders);
  const milkTrend14Days = await getMilkTrend(animalId, farmId, database);

  return {
    animal: mapAnimal(animalRow),
    stats: {
      totalMilkLitres,
      recordedMilkDays,
      averageMilkLitres: recordedMilkDays > 0
        ? Math.round((totalMilkLitres / recordedMilkDays) * 10) / 10
        : null,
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
