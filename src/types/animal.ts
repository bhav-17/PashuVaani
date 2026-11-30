export type AnimalSpecies = "Cow" | "Buffalo" | "Goat" | "Sheep" | "Other";
export type AnimalGender = "Female" | "Male" | "Unknown";

export type HealthCategory =
  | "General Observation"
  | "Symptoms"
  | "Vaccination"
  | "Treatment"
  | "Veterinary Visit"
  | "Other";

export type ReminderCategory =
  | "Vaccination"
  | "Deworming"
  | "Veterinary Appointment"
  | "Medicine"
  | "General Care"
  | "Other";

export type ReminderStatus = "pending" | "completed";
export type LanguageCode =
  | "en"
  | "hi"
  | "mr"
  | "gu"
  | "pa"
  | "ta"
  | "te"
  | "kn"
  | "bn";

export const SUPPORTED_LANGUAGE_CODES: LanguageCode[] = [
  "en",
  "hi",
  "mr",
  "gu",
  "pa",
  "ta",
  "te",
  "kn",
  "bn",
];

export const ANIMAL_SPECIES: AnimalSpecies[] = [
  "Cow",
  "Buffalo",
  "Goat",
  "Sheep",
  "Other",
];

export const ANIMAL_GENDERS: AnimalGender[] = ["Female", "Male", "Unknown"];

export const HEALTH_CATEGORIES: HealthCategory[] = [
  "General Observation",
  "Symptoms",
  "Vaccination",
  "Treatment",
  "Veterinary Visit",
  "Other",
];

export const REMINDER_CATEGORIES: ReminderCategory[] = [
  "Vaccination",
  "Deworming",
  "Veterinary Appointment",
  "Medicine",
  "General Care",
  "Other",
];

export interface Animal {
  id: number;
  name: string;
  tagNumber: string;
  species: AnimalSpecies;
  breed: string;
  gender: AnimalGender;
  dateOfBirth: string | null;
  ageMonths: number | null;
  weightKg: number | null;
  photoUrl: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AnimalWithSummary extends Animal {
  latestMilkLitres: number | null;
  latestMilkDate: string | null;
  averageMilkLitres: number | null;
  pendingRemindersCount: number;
  overdueRemindersCount: number;
  recentHealthCount: number;
  latestHealthNote: string | null;
  latestHealthCategory: HealthCategory | null;
}

export interface HealthRecord {
  id: number;
  animalId: number;
  animalName?: string;
  animalTag?: string;
  animalSpecies?: AnimalSpecies;
  recordDate: string;
  category: HealthCategory;
  title: string;
  description: string;
  isSerious: boolean;
  vetName: string | null;
  createdAt: string;
}

export interface MilkRecord {
  id: number;
  animalId: number;
  animalName?: string;
  animalTag?: string;
  animalSpecies?: AnimalSpecies;
  recordDate: string;
  quantityLitres: number;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Reminder {
  id: number;
  animalId: number;
  animalName?: string;
  animalTag?: string;
  animalSpecies?: AnimalSpecies;
  title: string;
  category: ReminderCategory;
  dueDate: string;
  notes: string | null;
  status: ReminderStatus;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type TimelineEventType =
  | "health"
  | "milk"
  | "reminder_created"
  | "reminder_completed";

export interface TimelineEvent {
  id: string;
  type: TimelineEventType;
  animalId: number;
  animalName: string;
  animalTag: string;
  date: string;
  timestamp: string;
  title: string;
  description: string;
  category?: string;
  isSerious?: boolean;
  quantityLitres?: number;
  sourceId: number;
}

export interface DailyMilkPoint {
  date: string;
  label: string;
  totalLitres: number;
  entriesCount: number;
}

export interface PerAnimalMilkSummary {
  animalId: number;
  animalName: string;
  tagNumber: string;
  species: AnimalSpecies;
  breed: string;
  totalLitres: number;
  recordedDays: number;
  averageLitres: number;
  latestLitres: number | null;
  latestDate: string | null;
}

export interface FarmSettings {
  farmName: string;
  farmerName: string;
  villageLocation: string;
  defaultLanguage: LanguageCode;
  speechEnabled: boolean;
  updatedAt: string;
}

export interface DashboardData {
  today: string;
  settings: FarmSettings;
  totals: {
    totalAnimals: number;
    speciesBreakdown: Array<{ species: AnimalSpecies; count: number }>;
    todayMilkLitres: number;
    todayMilkEntries: number;
    recordedDaysAverageMilk: number | null;
    totalRecordedMilkDays: number;
    pendingReminders: number;
    overdueReminders: number;
    dueTodayReminders: number;
    recentHealthAlerts: number;
  };
  milkTrend14Days: DailyMilkPoint[];
  animals: AnimalWithSummary[];
  upcomingReminders: Reminder[];
  recentHealthRecords: HealthRecord[];
  recentActivity: TimelineEvent[];
}

export interface AnimalProfileData {
  animal: Animal;
  stats: {
    totalMilkLitres: number;
    recordedMilkDays: number;
    averageMilkLitres: number | null;
    latestMilkLitres: number | null;
    latestMilkDate: string | null;
    pendingReminders: number;
    overdueReminders: number;
    healthRecordsCount: number;
  };
  milkTrend14Days: DailyMilkPoint[];
  healthRecords: HealthRecord[];
  milkRecords: MilkRecord[];
  reminders: Reminder[];
  timeline: TimelineEvent[];
}

export type AssistantActionType =
  | "log_health"
  | "log_milk"
  | "create_reminder";

export interface PendingAssistantAction {
  type: AssistantActionType;
  animalId: number;
  animalName: string;
  animalTag: string;
  animalSpecies: AnimalSpecies;
  animalBreed: string;
  summary: string;
  date: string;
  category?: HealthCategory | ReminderCategory;
  title?: string;
  description?: string;
  isSerious?: boolean;
  quantityLitres?: number;
  notes?: string;
  existingMilkRecord?: MilkRecord | null;
}

export interface AssistantFact {
  label: string;
  value: string;
  date?: string;
  source: "animal" | "health" | "milk" | "reminder";
}

export interface AssistantResponse {
  turnId?: number;
  reply: string;
  language: LanguageCode;
  cleanedTranscript?: string | null;
  intent:
    | "log_health"
    | "log_milk"
    | "create_reminder"
    | "query_today"
    | "query_history"
    | "query_health"
    | "query_milk_trend"
    | "query_reminders"
    | "query_animal_summary"
    | "clarify"
    | "help";
  matchedAnimal: Animal | null;
  facts: AssistantFact[];
  pendingAction: PendingAssistantAction | null;
  safetyNotice: string | null;
  aiMode: "local-nlu" | "openai" | "gemini";
  executed?: boolean;
}

export interface StoredAssistantTurn {
  id: number;
  animalId: number | null;
  matchedAnimal: Animal | null;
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
  createdAt: string;
}
