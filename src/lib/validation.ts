import {
  ANIMAL_GENDERS,
  ANIMAL_SPECIES,
  HEALTH_CATEGORIES,
  REMINDER_CATEGORIES,
  type AnimalGender,
  type AnimalSpecies,
  type HealthCategory,
  type LanguageCode,
  type ReminderCategory,
} from "@/types/animal";
import { getTodayISO, isValidISODate } from "@/lib/dates";
import { normalizeLanguageCode } from "@/lib/languages";

export interface ValidatedAnimalInput {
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
}

export function validateAnimalInput(
  body: Record<string, unknown>
): { data?: ValidatedAnimalInput; error?: string } {
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const tagNumber =
    typeof body.tagNumber === "string"
      ? body.tagNumber.trim().toUpperCase()
      : "";
  const species =
    typeof body.species === "string" ? body.species.trim() : "Cow";
  const breed = typeof body.breed === "string" ? body.breed.trim() : "";
  const gender =
    typeof body.gender === "string" ? body.gender.trim() : "Female";

  if (!name || name.length < 2) {
    return { error: "Animal name must be at least 2 characters." };
  }
  if (!tagNumber || tagNumber.length < 2) {
    return { error: "Tag number is required (e.g. COW-002)." };
  }
  if (!ANIMAL_SPECIES.includes(species as AnimalSpecies)) {
    return { error: `Species must be one of: ${ANIMAL_SPECIES.join(", ")}.` };
  }
  if (!ANIMAL_GENDERS.includes(gender as AnimalGender)) {
    return { error: `Gender must be one of: ${ANIMAL_GENDERS.join(", ")}.` };
  }

  let dateOfBirth: string | null = null;
  if (typeof body.dateOfBirth === "string" && body.dateOfBirth.trim()) {
    const dob = body.dateOfBirth.trim();
    if (!isValidISODate(dob)) {
      return { error: "Date of birth must be a valid YYYY-MM-DD date." };
    }
    dateOfBirth = dob;
  }

  let ageMonths: number | null = null;
  if (
    body.ageMonths !== undefined &&
    body.ageMonths !== null &&
    body.ageMonths !== ""
  ) {
    const parsed = Number(body.ageMonths);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 400) {
      return { error: "Age (in months) must be between 0 and 400." };
    }
    ageMonths = Math.round(parsed);
  }

  let weightKg: number | null = null;
  if (
    body.weightKg !== undefined &&
    body.weightKg !== null &&
    body.weightKg !== ""
  ) {
    const parsed = Number(body.weightKg);
    if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 2000) {
      return { error: "Weight (kg) must be a positive number." };
    }
    weightKg = Math.round(parsed * 10) / 10;
  }

  const photoUrl =
    typeof body.photoUrl === "string" && body.photoUrl.trim()
      ? body.photoUrl.trim()
      : null;

  const notes =
    typeof body.notes === "string" && body.notes.trim()
      ? body.notes.trim()
      : null;

  return {
    data: {
      name,
      tagNumber,
      species: species as AnimalSpecies,
      breed,
      gender: gender as AnimalGender,
      dateOfBirth,
      ageMonths,
      weightKg,
      photoUrl,
      notes,
    },
  };
}

const SERIOUS_SYMPTOM_PATTERNS = [
  /high fever|fever|bukhar|बुखार|ताप|તાવ|ਬੁਖਾਰ|காய்ச்சல்|జ్వరం|ಜ್ವರ|জ্বর/i,
  /not eating|stopped eating|off feed|चारा नहीं|नहीं खा|खात नाही|ખાતી નથી|ਨਹੀਂ ਖਾ|சாப்பிடவில்லை|తినడం లేదు|ತಿನ್ನುತ್ತಿಲ್ಲ|খাচ্ছে না/i,
  /bleeding|blood|खून|रक्त|લોહી|ਖੂਨ|இரத்தம்|రక్తం|ರಕ್ತ|রক্ত/i,
  /bloat|swollen|afara|अफारा|सूज|સોજો|ਸੋਜ|வீக்கம்|వాపు|ಊತ|ফোলা/i,
  /diarrhea|loose motion|दस्त|जुलाब|ઝાડા|ਦਸਤ|வயிற்றுப்போக்கு|విరేచనాలు|ಭೇದಿ|পাতলা পায়খানা/i,
  /limping|unable to stand|collapse|लंगड़ा|लंगड|લંગડ|ਲੰਗੜ/i,
  /mastitis|udder swollen|थनैला|स्तनदाह/i,
  /breathing|cough|सांस|खांसी|खोकला|ઉધરસ|ਖੰਘ|இருமல்|దగ్గు|ಕೆಮ್ಮು|কাশি/i,
];

export function detectSeriousSymptom(text: string): boolean {
  return SERIOUS_SYMPTOM_PATTERNS.some((pattern) => pattern.test(text));
}

export function validateHealthInput(body: Record<string, unknown>): {
  data?: {
    animalId: number;
    recordDate: string;
    category: HealthCategory;
    title: string;
    description: string;
    isSerious: boolean;
    vetName: string | null;
  };
  error?: string;
} {
  const animalId = Number(body.animalId);
  if (!Number.isInteger(animalId) || animalId <= 0) {
    return { error: "A valid animal must be selected." };
  }
  const recordDate =
    typeof body.recordDate === "string" && body.recordDate.trim()
      ? body.recordDate.trim()
      : getTodayISO();
  if (!isValidISODate(recordDate)) {
    return { error: "Record date must be YYYY-MM-DD." };
  }
  const category =
    typeof body.category === "string"
      ? body.category.trim()
      : "General Observation";
  if (!HEALTH_CATEGORIES.includes(category as HealthCategory)) {
    return {
      error: `Category must be one of: ${HEALTH_CATEGORIES.join(", ")}.`,
    };
  }
  const description =
    typeof body.description === "string" ? body.description.trim() : "";
  const title =
    typeof body.title === "string" && body.title.trim()
      ? body.title.trim()
      : description.slice(0, 72);
  if (!description || description.length < 3) {
    return { error: "Observation or clinical notes are required." };
  }
  const vetName =
    typeof body.vetName === "string" && body.vetName.trim()
      ? body.vetName.trim()
      : null;

  const isSerious =
    typeof body.isSerious === "boolean"
      ? body.isSerious
      : category === "Symptoms" ||
        detectSeriousSymptom(`${title} ${description}`);

  return {
    data: {
      animalId,
      recordDate,
      category: category as HealthCategory,
      title,
      description,
      isSerious,
      vetName,
    },
  };
}

export function validateMilkInput(body: Record<string, unknown>): {
  data?: {
    animalId: number;
    recordDate: string;
    quantityLitres: number;
    notes: string | null;
    replaceExisting: boolean;
  };
  error?: string;
} {
  const animalId = Number(body.animalId);
  if (!Number.isInteger(animalId) || animalId <= 0) {
    return { error: "Please select a valid animal." };
  }
  const recordDate =
    typeof body.recordDate === "string" && body.recordDate.trim()
      ? body.recordDate.trim()
      : getTodayISO();
  if (!isValidISODate(recordDate)) {
    return { error: "Date must be YYYY-MM-DD." };
  }
  const quantityLitres = Number(body.quantityLitres);
  if (
    !Number.isFinite(quantityLitres) ||
    quantityLitres <= 0 ||
    quantityLitres > 120
  ) {
    return { error: "Milk quantity must be between 0.1 and 120 litres." };
  }
  const notes =
    typeof body.notes === "string" && body.notes.trim()
      ? body.notes.trim()
      : null;

  return {
    data: {
      animalId,
      recordDate,
      quantityLitres: Math.round(quantityLitres * 100) / 100,
      notes,
      replaceExisting: Boolean(body.replaceExisting),
    },
  };
}

export function validateReminderInput(body: Record<string, unknown>): {
  data?: {
    animalId: number;
    title: string;
    category: ReminderCategory;
    dueDate: string;
    notes: string | null;
  };
  error?: string;
} {
  const animalId = Number(body.animalId);
  if (!Number.isInteger(animalId) || animalId <= 0) {
    return { error: "Please select a valid animal." };
  }
  const title = typeof body.title === "string" ? body.title.trim() : "";
  if (!title || title.length < 2) {
    return { error: "Reminder title is required." };
  }
  const category =
    typeof body.category === "string" ? body.category.trim() : "General Care";
  if (!REMINDER_CATEGORIES.includes(category as ReminderCategory)) {
    return {
      error: `Reminder category must be one of: ${REMINDER_CATEGORIES.join(", ")}.`,
    };
  }
  const dueDate =
    typeof body.dueDate === "string" && body.dueDate.trim()
      ? body.dueDate.trim()
      : getTodayISO();
  if (!isValidISODate(dueDate)) {
    return { error: "Due date must be YYYY-MM-DD." };
  }
  const notes =
    typeof body.notes === "string" && body.notes.trim()
      ? body.notes.trim()
      : null;

  return {
    data: {
      animalId,
      title,
      category: category as ReminderCategory,
      dueDate,
      notes,
    },
  };
}

export function validateFarmSettingsInput(body: Record<string, unknown>): {
  data?: {
    farmName: string;
    farmerName: string;
    villageLocation: string;
    defaultLanguage: LanguageCode;
    speechEnabled: boolean;
  };
  error?: string;
} {
  const farmName =
    typeof body.farmName === "string" ? body.farmName.trim() : "";
  const farmerName =
    typeof body.farmerName === "string" ? body.farmerName.trim() : "";
  const villageLocation =
    typeof body.villageLocation === "string"
      ? body.villageLocation.trim()
      : "";
  const defaultLanguage = normalizeLanguageCode(body.defaultLanguage);
  const speechEnabled =
    typeof body.speechEnabled === "boolean" ? body.speechEnabled : true;

  if (!farmName) return { error: "Farm name is required." };
  if (!farmerName) return { error: "Farmer name is required." };

  return {
    data: {
      farmName,
      farmerName,
      villageLocation,
      defaultLanguage,
      speechEnabled,
    },
  };
}
