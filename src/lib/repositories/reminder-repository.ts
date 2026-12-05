import { getAppDatabase } from "../db/async-database.ts";
import { getTodayISO } from "../dates.ts";
import type {
  AnimalSpecies,
  Reminder,
  ReminderCategory,
  ReminderStatus,
} from "../../types/animal.ts";

interface ReminderRow {
  id: number;
  farm_id: string;
  animal_id: number;
  animal_name: string;
  animal_tag: string;
  animal_species: AnimalSpecies;
  title: string;
  category: ReminderCategory;
  due_date: string;
  notes: string | null;
  status: ReminderStatus;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

function mapReminder(row: ReminderRow): Reminder {
  return {
    id: row.id,
    animalId: row.animal_id,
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

const REMINDER_SELECT = `SELECT r.*, a.name AS animal_name, a.tag_number AS animal_tag,
  a.species AS animal_species
  FROM reminders r
  JOIN animals a ON a.id = r.animal_id AND a.farm_id = r.farm_id`;

export type ReminderFilterStatus =
  | "all"
  | "pending"
  | "overdue"
  | "today"
  | "upcoming"
  | "completed";

export async function listRemindersAsync(
  filters: { animalId?: number; status?: ReminderFilterStatus } = {},
  farmId: string
): Promise<Reminder[]> {
  const where = ["r.farm_id = ?"];
  const args: (string | number)[] = [farmId];
  if (filters.animalId) {
    where.push("r.animal_id = ?");
    args.push(filters.animalId);
  }

  const today = getTodayISO();
  switch (filters.status) {
    case "pending":
      where.push("r.status = 'pending'");
      break;
    case "overdue":
      where.push("r.status = 'pending' AND r.due_date < ?");
      args.push(today);
      break;
    case "today":
      where.push("r.status = 'pending' AND r.due_date = ?");
      args.push(today);
      break;
    case "upcoming":
      where.push("r.status = 'pending' AND r.due_date > ?");
      args.push(today);
      break;
    case "completed":
      where.push("r.status = 'completed'");
      break;
    default:
      break;
  }

  const rows = await getAppDatabase().queryAll<ReminderRow>(
    `${REMINDER_SELECT}
     WHERE ${where.join(" AND ")}
     ORDER BY CASE WHEN r.status = 'pending' THEN 0 ELSE 1 END,
       r.due_date ASC, r.id DESC`,
    args
  );
  return rows.map(mapReminder);
}

export async function getReminderByIdAsync(
  id: number,
  farmId: string
): Promise<Reminder | null> {
  const row = await getAppDatabase().queryOne<ReminderRow>(
    `${REMINDER_SELECT} WHERE r.id = ? AND r.farm_id = ? LIMIT 1`,
    [id, farmId]
  );
  return row ? mapReminder(row) : null;
}

export interface NewReminderInput {
  animalId: number;
  title: string;
  category: ReminderCategory;
  dueDate: string;
  notes: string | null;
}

export async function createReminderAsync(
  input: NewReminderInput,
  farmId: string
): Promise<Reminder | null> {
  return getAppDatabase().transaction(async (transaction) => {
    const animal = await transaction.queryOne<{ id: number }>(
      "SELECT id FROM animals WHERE id = ? AND farm_id = ?",
      [input.animalId, farmId]
    );
    if (!animal) return null;

    const inserted = await transaction.execute(
      `INSERT INTO reminders (animal_id, farm_id, title, category, due_date, notes, status)
       VALUES (?, ?, ?, ?, ?, ?, 'pending')`,
      [input.animalId, farmId, input.title, input.category, input.dueDate, input.notes]
    );
    if (inserted.lastInsertRowid === null) {
      throw new Error("Reminder was created without a generated record ID.");
    }
    const row = await transaction.queryOne<ReminderRow>(
      `${REMINDER_SELECT} WHERE r.id = ? AND r.farm_id = ?`,
      [Number(inserted.lastInsertRowid), farmId]
    );
    return row ? mapReminder(row) : null;
  });
}

export type ReminderUpdateInput = Partial<{
  title: string;
  category: ReminderCategory;
  dueDate: string;
  notes: string | null;
  status: ReminderStatus;
}>;

export async function updateReminderAsync(
  id: number,
  input: ReminderUpdateInput,
  farmId: string
): Promise<Reminder | null> {
  return getAppDatabase().transaction(async (transaction) => {
    const existing = await transaction.queryOne<ReminderRow>(
      `${REMINDER_SELECT} WHERE r.id = ? AND r.farm_id = ?`,
      [id, farmId]
    );
    if (!existing) return null;

    const nextStatus = input.status ?? existing.status;
    const completedAt = nextStatus === "completed"
      ? existing.completed_at ?? new Date().toISOString()
      : null;
    await transaction.execute(
      `UPDATE reminders
       SET title = ?, category = ?, due_date = ?, notes = ?, status = ?,
           completed_at = ?, updated_at = datetime('now')
       WHERE id = ? AND farm_id = ?`,
      [
        input.title ?? existing.title,
        input.category ?? existing.category,
        input.dueDate ?? existing.due_date,
        input.notes !== undefined ? input.notes : existing.notes,
        nextStatus,
        completedAt,
        id,
        farmId,
      ]
    );
    const row = await transaction.queryOne<ReminderRow>(
      `${REMINDER_SELECT} WHERE r.id = ? AND r.farm_id = ?`,
      [id, farmId]
    );
    return row ? mapReminder(row) : null;
  });
}

export async function deleteReminderAsync(id: number, farmId: string): Promise<boolean> {
  const result = await getAppDatabase().execute(
    "DELETE FROM reminders WHERE id = ? AND farm_id = ?",
    [id, farmId]
  );
  return result.rowsAffected > 0;
}
