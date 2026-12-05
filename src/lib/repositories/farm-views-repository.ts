import { formatShortDate, getTodayISO } from "../dates.ts";
import { getAppDatabase } from "../db/async-database.ts";
import type {
  AnimalProfileData,
  AnimalSpecies,
  DashboardData,
  TimelineEvent,
} from "../../types/animal.ts";
import { getAnimalByIdAsync, listAnimalsAsync } from "./animals-repository.ts";
import { getFarmSettingsAsync } from "./settings-repository.ts";
import { listHealthRecordsAsync } from "./health-repository.ts";
import {
  getDailyMilkTrendAsync,
  listMilkRecordsAsync,
} from "./milk-repository.ts";
import { listRemindersAsync } from "./reminder-repository.ts";

export async function getTimelineEventsAsync(
  options: { animalId?: number; limit?: number } = {},
  farmId: string
): Promise<TimelineEvent[]> {
  const [health, milk, reminders] = await Promise.all([
    listHealthRecordsAsync({ animalId: options.animalId }, farmId),
    listMilkRecordsAsync({ animalId: options.animalId }, farmId),
    listRemindersAsync({ animalId: options.animalId }, farmId),
  ]);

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
      timestamp: record.createdAt,
      title: `${record.quantityLitres} L milk recorded`,
      description: record.notes || `Daily milk yield logged for ${record.animalName ?? "animal"}.`,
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

  events.sort((left, right) => {
    if (left.date !== right.date) return right.date.localeCompare(left.date);
    return right.timestamp.localeCompare(left.timestamp);
  });
  return options.limit ? events.slice(0, Math.max(1, options.limit)) : events;
}

export async function getAnimalProfileDataAsync(
  animalId: number,
  farmId: string
): Promise<AnimalProfileData | null> {
  const animal = await getAnimalByIdAsync(animalId, farmId);
  if (!animal) return null;

  const [healthRecords, milkRecords, reminders, timeline, milkTrend14Days] =
    await Promise.all([
      listHealthRecordsAsync({ animalId }, farmId),
      listMilkRecordsAsync({ animalId }, farmId),
      listRemindersAsync({ animalId }, farmId),
      getTimelineEventsAsync({ animalId }, farmId),
      getDailyMilkTrendAsync(14, animalId, farmId),
    ]);

  const today = getTodayISO();
  const totalMilkLitres = Math.round(
    milkRecords.reduce((sum, record) => sum + record.quantityLitres, 0) * 100
  ) / 100;
  const recordedMilkDays = milkRecords.length;
  const pendingReminders = reminders.filter((reminder) => reminder.status === "pending");
  const overdueReminders = pendingReminders.filter((reminder) => reminder.dueDate < today);

  return {
    animal,
    stats: {
      totalMilkLitres,
      recordedMilkDays,
      averageMilkLitres: recordedMilkDays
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

export async function getDashboardDataAsync(farmId: string): Promise<DashboardData> {
  const today = getTodayISO();
  const [settings, animals, milkRecords, pendingReminders, recentHealthRecords, milkTrend14Days, recentActivity, dailyTotals] =
    await Promise.all([
      getFarmSettingsAsync(farmId),
      listAnimalsAsync({}, farmId),
      listMilkRecordsAsync({}, farmId),
      listRemindersAsync({ status: "pending" }, farmId),
      listHealthRecordsAsync({ limit: 8 }, farmId),
      getDailyMilkTrendAsync(14, undefined, farmId),
      getTimelineEventsAsync({ limit: 12 }, farmId),
      getAppDatabase().queryAll<{ record_date: string; total: number }>(
        `SELECT record_date, SUM(quantity_litres) AS total
         FROM milk_records WHERE farm_id = ?
         GROUP BY record_date ORDER BY record_date DESC`,
        [farmId]
      ),
    ]);

  const speciesMap = new Map<AnimalSpecies, number>();
  for (const animal of animals) {
    speciesMap.set(animal.species, (speciesMap.get(animal.species) ?? 0) + 1);
  }
  const speciesBreakdown = Array.from(speciesMap.entries()).map(
    ([species, count]) => ({ species, count })
  );

  const todayRecords = milkRecords.filter((record) => record.recordDate === today);
  const todayMilkLitres = Math.round(
    todayRecords.reduce((sum, record) => sum + record.quantityLitres, 0) * 100
  ) / 100;
  const totalRecordedMilkDays = dailyTotals.length;
  const totalMilk = dailyTotals.reduce((sum, row) => sum + Number(row.total), 0);
  const recordedDaysAverageMilk = totalRecordedMilkDays
    ? Math.round((totalMilk / totalRecordedMilkDays) * 10) / 10
    : null;
  const overdueReminders = pendingReminders.filter((reminder) => reminder.dueDate < today);
  const dueTodayReminders = pendingReminders.filter((reminder) => reminder.dueDate === today);
  const recentHealthAlerts = recentHealthRecords.filter(
    (record) => record.isSerious || record.category === "Symptoms"
  ).length;

  return {
    today,
    settings,
    totals: {
      totalAnimals: animals.length,
      speciesBreakdown,
      todayMilkLitres,
      todayMilkEntries: todayRecords.length,
      recordedDaysAverageMilk,
      totalRecordedMilkDays,
      pendingReminders: pendingReminders.length,
      overdueReminders: overdueReminders.length,
      dueTodayReminders: dueTodayReminders.length,
      recentHealthAlerts,
    },
    milkTrend14Days,
    animals,
    upcomingReminders: pendingReminders.slice(0, 8),
    recentHealthRecords,
    recentActivity,
  };
}
