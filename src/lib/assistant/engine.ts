import {
  enhanceGroundedReply,
  extractStructuredIntentWithLLM,
  getActiveAiMode,
} from "@/lib/assistant/ai-provider";
import { parseUtterance, type ParsedUtterance } from "@/lib/assistant/nlu";
import { formatLongDate, formatShortDate, getTodayISO } from "@/lib/dates";
import { LANGUAGES } from "@/lib/languages";
import { recordDailyMilkAsync } from "@/lib/repositories/milk-repository";
import { getAnimalByIdAsync, listAnimalsAsync } from "@/lib/repositories/animals-repository";
import { createHealthRecordAsync, listHealthRecordsAsync } from "@/lib/repositories/health-repository";
import { listMilkRecordsAsync } from "@/lib/repositories/milk-repository";
import { createReminderAsync, listRemindersAsync } from "@/lib/repositories/reminder-repository";
import { detectSeriousSymptom } from "@/lib/validation";
import type {
  Animal,
  AssistantFact,
  AssistantResponse,
  HealthCategory,
  LanguageCode,
  PendingAssistantAction,
  ReminderCategory,
} from "@/types/animal";

function getVetSafetyNotice(lang: LanguageCode): string {
  return LANGUAGES[lang]?.vetSafetyNotice ?? LANGUAGES.en.vetSafetyNotice;
}

function buildAnimalFacts(animal: Animal): AssistantFact[] {
  // Action confirmations should not be polluted with unrelated recent symptoms
  // or milk entries. Relevant historical facts are fetched by query handlers.
  return [
    {
      label: "Animal",
      value: `${animal.name} (${animal.tagNumber} · ${animal.breed || animal.species})`,
      source: "animal",
    },
  ];
}

export async function interpretAssistantMessage(params: {
  message: string;
  alternatives?: string[];
  language: LanguageCode;
  focusAnimalId?: number;
  farmId: string;
}): Promise<AssistantResponse> {
  const animals = await listAnimalsAsync(undefined, params.farmId);
  const today = getTodayISO();

  // 1. Always run fast hardened local NLU first (fuzzy animal matching, spoken numbers, ASR typo cleanup)
  const localParsed = parseUtterance(
    params.message,
    animals,
    params.language,
    params.focusAnimalId,
    params.alternatives
  );

  // 2. When an LLM key is configured, also run structured LLM NLU to fix noisy voice transcripts & complex phrasing
  const llmParsed = await extractStructuredIntentWithLLM({
    rawMessage: localParsed.raw,
    alternatives: params.alternatives,
    animals,
    today,
    preferredLanguage: localParsed.language,
    focusAnimalId: params.focusAnimalId,
  });

  const llmAnimal =
    llmParsed && llmParsed.animalId !== null
      ? animals.find((a) => a.id === llmParsed.animalId) ?? null
      : null;

  const parsed: ParsedUtterance = llmParsed
    ? {
        raw: localParsed.raw,
        normalized: llmParsed.cleanedTranscript,
        language: llmParsed.language,
        intent:
          localParsed.intent === "query_history"
            ? "query_history"
            : llmParsed.intent === "clarify" && localParsed.intent !== "clarify"
              ? localParsed.intent
              : llmParsed.intent,
        matchedAnimal: llmAnimal ?? localParsed.matchedAnimal,
        date: localParsed.intent === "query_history" ? localParsed.date : llmParsed.date,
        historyStartDate: localParsed.historyStartDate,
        historyEndDate: localParsed.historyEndDate,
        quantityLitres:
          llmParsed.quantityLitres ?? localParsed.quantityLitres,
        healthCategory: llmParsed.healthCategory,
        reminderCategory: llmParsed.reminderCategory,
        extractedTitle: llmParsed.title || localParsed.extractedTitle,
        isSerious:
          llmParsed.isSerious ||
          localParsed.isSerious ||
          detectSeriousSymptom(llmParsed.description),
      }
    : localParsed;

  const correctedDescription = llmParsed?.description || parsed.normalized;
  const cleanedTranscript =
    parsed.normalized.toLowerCase() !== params.message.trim().toLowerCase()
      ? parsed.normalized
      : null;

  const lang = parsed.language;
  const animal = parsed.matchedAnimal;
  const detectedAiMode = llmParsed?.mode ?? getActiveAiMode();

  // The hackathon prototype intentionally demonstrates one task: dairy milk
  // logging and recall. Keep health/reminder storage and APIs intact for later,
  // but do not create those records through the primary voice flow.
  if ((parsed.intent as string) === "log_health" || (parsed.intent as string) === "create_reminder") {
    return {
      reply:
        lang === "gu"
          ? "આ પ્રોટોટાઇપમાં હું દૂધની માત્રા નોંધાવી શકું છું અને જૂના દૂધના રેકોર્ડ જણાવી શકું છું. ઉદાહરણ: ગૌરીએ આજે 8 લિટર દૂધ આપ્યું."
          : lang === "hi"
            ? "इस प्रोटोटाइप में मैं दूध की मात्रा दर्ज कर सकता हूँ और पुराने दूध के रिकॉर्ड बता सकता हूँ। जैसे कहें: गौरी ने आज 8 लीटर दूध दिया।"
            : "For this prototype, I can record milk yields and recall past milk records. Try saying: Gauri gave 8 litres of milk today.",
      language: lang,
      cleanedTranscript,
      intent: "help",
      matchedAnimal: animal,
      facts: [],
      pendingAction: null,
      safetyNotice: null,
      aiMode: "local-nlu",
    };
  }

  const needsAnimal = [
    "log_health",
    "log_milk",
    "create_reminder",
    "query_today",
    "query_history",
    "query_milk_trend",
    "query_health",
    "query_animal_summary",
  ].includes(parsed.intent);

  if (needsAnimal && !animal) {
    const names = animals.map((a) => `${a.name} (${a.tagNumber})`).join(", ");
    const reply =
      lang === "gu"
        ? animals.length
          ? `તમે કયા પશુ વિશે વાત કરી રહ્યા છો? તમારા ફાર્મમાં નોંધાયેલા પશુઓ: ${names}.`
          : "હજુ કોઈ પશુ નોંધાયેલું નથી. કૃપા કરીને પહેલાં એક પશુ ઉમેરો."
        : lang === "hi"
          ? animals.length
            ? `कृपया बताएं कि आप किस पशु की बात कर रहे हैं? पंजीकृत पशु: ${names}।`
            : "अभी कोई पशु पंजीकृत नहीं है। कृपया पहले पशु को जोड़ें।"
          : animals.length
            ? `Which animal are you referring to? Registered animals on your farm: ${names}.`
            : "There are no animals registered yet. Please register an animal first.";
    return {
      reply,
      language: lang,
      cleanedTranscript,
      intent: "clarify",
      matchedAnimal: null,
      facts: [],
      pendingAction: null,
      safetyNotice: null,
      aiMode: detectedAiMode,
    };
  }

  // 1. LOG HEALTH (confirmation required)
  if (parsed.intent === "log_health" && animal) {
    const facts = buildAnimalFacts(animal);
    const safetyNotice = parsed.isSerious ? getVetSafetyNotice(lang) : null;

    const pendingAction: PendingAssistantAction = {
      type: "log_health",
      animalId: animal.id,
      animalName: animal.name,
      animalTag: animal.tagNumber,
      animalSpecies: animal.species,
      animalBreed: animal.breed,
      summary: `${parsed.healthCategory} on ${formatShortDate(parsed.date)}`,
      date: parsed.date,
      category: parsed.healthCategory,
      title: parsed.extractedTitle,
      description: correctedDescription,
      isSerious: parsed.isSerious,
    };

    const draftReply =
      lang === "hi"
        ? `मैंने ${animal.name} (${animal.tagNumber}) के लिए ${formatShortDate(parsed.date)} का स्वास्थ्य अवलोकन तैयार किया है (${parsed.healthCategory})। सहेजने के लिए कृपया नीचे पुष्टि करें।`
        : `I have prepared a ${parsed.healthCategory.toLowerCase()} note for ${animal.name} (${animal.tagNumber}) on ${formatShortDate(parsed.date)}. Please review or edit any detail below and confirm to save.`;

    const enhanced = await enhanceGroundedReply({
      userMessage: parsed.normalized,
      draftReply,
      facts,
      language: lang,
      safetyNotice,
    });

    return {
      reply: enhanced.reply,
      language: lang,
      cleanedTranscript,
      intent: "log_health",
      matchedAnimal: animal,
      facts,
      pendingAction,
      safetyNotice,
      aiMode: enhanced.mode,
    };
  }

  // 2. LOG MILK (confirmation required, checks duplicate date)
  if (parsed.intent === "log_milk" && animal && parsed.quantityLitres !== null) {
    const existingMilk = getMilkRecordByAnimalAndDate(animal.id, parsed.date, params.farmId);
    const facts = buildAnimalFacts(animal);
    if (existingMilk) {
      facts.unshift({
        label: "Existing Entry",
        value: `${existingMilk.quantityLitres} L already logged`,
        date: existingMilk.recordDate,
        source: "milk",
      });
    }

    const pendingAction: PendingAssistantAction = {
      type: "log_milk",
      animalId: animal.id,
      animalName: animal.name,
      animalTag: animal.tagNumber,
      animalSpecies: animal.species,
      animalBreed: animal.breed,
      summary: `${parsed.quantityLitres} L on ${formatShortDate(parsed.date)}`,
      date: parsed.date,
      quantityLitres: parsed.quantityLitres,
      notes: "Logged via Voice Companion",
      existingMilkRecord: existingMilk,
    };

    const draftReply = existingMilk
      ? lang === "gu"
        ? `${formatShortDate(parsed.date)}ના રોજ ${animal.name} માટે ${existingMilk.quantityLitres} લિટર દૂધ પહેલેથી નોંધાયેલું છે. શું તમે તેને બદલીને ${parsed.quantityLitres} લિટર કરવા માંગો છો?`
        : lang === "hi"
          ? `${animal.name} के लिए ${formatShortDate(parsed.date)} को पहले से ${existingMilk.quantityLitres} लीटर दूध दर्ज है। क्या आप इसे ${parsed.quantityLitres} लीटर से बदलना चाहते हैं?`
          : `${animal.name} already has ${existingMilk.quantityLitres} L recorded for ${formatShortDate(parsed.date)}. Confirm below if you want to update that daily total to ${parsed.quantityLitres} L.`
      : lang === "gu"
        ? `${animal.name} (${animal.tagNumber}) માટે ${formatShortDate(parsed.date)}ના રોજ ${parsed.quantityLitres} લિટર દૂધ નોંધવા તૈયાર છે. સાચવવા માટે નીચે પુષ્ટિ કરો.`
        : lang === "hi"
          ? `${animal.name} (${animal.tagNumber}) के लिए ${formatShortDate(parsed.date)} को ${parsed.quantityLitres} लीटर दूध तैयार है। सहेजने के लिए कृपया पुष्टि करें।`
          : `Ready to record ${parsed.quantityLitres} litres of milk for ${animal.name} (${animal.tagNumber}) on ${formatShortDate(parsed.date)}. Please confirm below to save.`;

    const enhanced = await enhanceGroundedReply({
      userMessage: parsed.normalized,
      draftReply,
      facts,
      language: lang,
      safetyNotice: null,
    });

    return {
      reply: enhanced.reply,
      language: lang,
      cleanedTranscript,
      intent: "log_milk",
      matchedAnimal: animal,
      facts,
      pendingAction,
      safetyNotice: null,
      aiMode: enhanced.mode,
    };
  }

  // 3. CREATE REMINDER (confirmation required)
  if (parsed.intent === "create_reminder" && animal) {
    const facts = buildAnimalFacts(animal);
    const pendingAction: PendingAssistantAction = {
      type: "create_reminder",
      animalId: animal.id,
      animalName: animal.name,
      animalTag: animal.tagNumber,
      animalSpecies: animal.species,
      animalBreed: animal.breed,
      summary: `${parsed.extractedTitle} · Due ${formatShortDate(parsed.date)}`,
      date: parsed.date,
      category: parsed.reminderCategory,
      title: parsed.extractedTitle,
      notes: correctedDescription,
    };

    const draftReply =
      lang === "hi"
        ? `${animal.name} (${animal.tagNumber}) के लिए ${formatShortDate(parsed.date)} को "${parsed.extractedTitle}" का रिमाइंडर तैयार है। सहेजने के लिए नीचे पुष्टि करें।`
        : `I have prepared a ${parsed.reminderCategory.toLowerCase()} reminder for ${animal.name} (${animal.tagNumber}) due ${formatShortDate(parsed.date)}: "${parsed.extractedTitle}". Confirm below to add it to your care schedule.`;

    const enhanced = await enhanceGroundedReply({
      userMessage: parsed.normalized,
      draftReply,
      facts,
      language: lang,
      safetyNotice: null,
    });

    return {
      reply: enhanced.reply,
      language: lang,
      cleanedTranscript,
      intent: "create_reminder",
      matchedAnimal: animal,
      facts,
      pendingAction,
      safetyNotice: null,
      aiMode: enhanced.mode,
    };
  }

  // 4. QUERY TODAY / SPECIFIC DATE / HISTORICAL RANGE EVENTS
  if ((parsed.intent === "query_today" || parsed.intent === "query_history") && animal) {
    const isHistoryQuery = parsed.intent === "query_history";
    const rangeStart = parsed.historyStartDate ?? parsed.date;
    const rangeEnd = parsed.historyEndDate ?? parsed.date;
    const inRange = (date: string) => date >= rangeStart && date <= rangeEnd;

    const health = (await listHealthRecordsAsync({ animalId: animal.id }, params.farmId)).filter((h) =>
      inRange(h.recordDate)
    );
    const milk = (await listMilkRecordsAsync({ animalId: animal.id }, params.farmId)).filter((m) =>
      inRange(m.recordDate)
    );
    const reminders = (await listRemindersAsync({ animalId: animal.id }, params.farmId)).filter(
      (r) =>
        inRange(r.dueDate) ||
        inRange(r.createdAt.slice(0, 10)) ||
        Boolean(r.completedAt && inRange(r.completedAt.slice(0, 10)))
    );

    const facts: AssistantFact[] = [
      {
        label: "Animal",
        value: `${animal.name} (${animal.tagNumber})`,
        source: "animal",
      },
      ...health.map((h) => ({
        label: h.category,
        value: h.description,
        date: h.recordDate,
        source: "health" as const,
      })),
      ...milk.map((m) => ({
        label: "Milk Recorded",
        value: `${m.quantityLitres} L`,
        date: m.recordDate,
        source: "milk" as const,
      })),
      ...reminders.map((r) => ({
        label: `Reminder (${r.status})`,
        value: r.title,
        date: r.dueDate,
        source: "reminder" as const,
      })),
    ];

    const partsEn: string[] = [];
    const partsHi: string[] = [];
    const partsGu: string[] = [];

    if (health.length) {
      partsEn.push(
        `Health: ${health.map((h) => `${formatShortDate(h.recordDate)} — ${h.category}: "${h.description}"`).join("; ")}`
      );
      partsHi.push(
        `स्वास्थ्य: ${health.map((h) => `${formatShortDate(h.recordDate)} को "${h.description}"`).join("; ")}`
      );
      partsGu.push(
        `આરોગ્ય: ${health.map((h) => `${formatShortDate(h.recordDate)}ના રોજ "${h.description}"`).join("; ")}`
      );
    }
    if (milk.length) {
      partsEn.push(
        `Milk: ${milk.map((m) => `${formatShortDate(m.recordDate)} — ${m.quantityLitres} litres`).join(", ")}`
      );
      partsHi.push(
        `दूध: ${milk.map((m) => `${formatShortDate(m.recordDate)} को ${m.quantityLitres} लीटर`).join(", ")}`
      );
      partsGu.push(
        `દૂધ: ${milk.map((m) => `${formatShortDate(m.recordDate)}ના રોજ ${m.quantityLitres} લિટર`).join(", ")}`
      );
    }
    if (reminders.length) {
      partsEn.push(
        `Care tasks: ${reminders.map((r) => `${formatShortDate(r.dueDate)} — ${r.title} (${r.status})`).join("; ")}`
      );
      partsHi.push(
        `देखभाल कार्य: ${reminders.map((r) => `${formatShortDate(r.dueDate)} को ${r.title} (${r.status})`).join("; ")}`
      );
      partsGu.push(
        `સંભાળના કામ: ${reminders.map((r) => `${formatShortDate(r.dueDate)}ના રોજ ${r.title} (${r.status})`).join("; ")}`
      );
    }

    const hasSerious = health.some((h) => h.isSerious);
    const safetyNotice = hasSerious ? getVetSafetyNotice(lang) : null;
    const dateLabel = isHistoryQuery
      ? `${formatLongDate(rangeStart)} – ${formatLongDate(rangeEnd)}`
      : rangeEnd === today
        ? lang === "gu" ? "આજે" : lang === "hi" ? "आज" : "today"
        : formatLongDate(rangeEnd);

    const draftReply =
      partsEn.length === 0
        ? lang === "gu"
          ? `${animal.name} (${animal.tagNumber}) માટે ${dateLabel} દરમિયાન આરોગ્ય, દૂધ અથવા સંભાળનો કોઈ રેકોર્ડ મળ્યો નથી.`
          : lang === "hi"
            ? `${animal.name} (${animal.tagNumber}) के लिए ${dateLabel} के दौरान कोई स्वास्थ्य, दूध या देखभाल रिकॉर्ड दर्ज नहीं है।`
            : `I couldn't find any health, milk, or care records for ${animal.name} (${animal.tagNumber}) between ${dateLabel}. No events are recorded for that period.`
        : lang === "gu"
          ? `${dateLabel} દરમિયાન ${animal.name} (${animal.tagNumber})ના ફાર્મ રેકોર્ડ: ${partsGu.join("। ")}.`
          : lang === "hi"
            ? `${dateLabel} के दौरान ${animal.name} (${animal.tagNumber}) के रिकॉर्ड: ${partsHi.join("। ")}।`
            : `Here is what the farm records show for ${animal.name} (${animal.tagNumber}) between ${dateLabel}: ${partsEn.join(". ")}.`;

    const enhanced = await enhanceGroundedReply({
      userMessage: parsed.normalized,
      draftReply,
      facts,
      language: lang,
      safetyNotice,
    });

    return {
      reply: enhanced.reply,
      language: lang,
      cleanedTranscript,
      intent: parsed.intent,
      matchedAnimal: animal,
      facts,
      pendingAction: null,
      safetyNotice,
      aiMode: enhanced.mode,
    };
  }

  // 5. QUERY MILK TREND
  if (parsed.intent === "query_milk_trend" && animal) {
    const milk = await listMilkRecordsAsync({ animalId: animal.id }, params.farmId);
    const facts: AssistantFact[] = [
      {
        label: "Animal",
        value: `${animal.name} (${animal.tagNumber})`,
        source: "animal",
      },
      ...milk.slice(0, 5).map((m) => ({
        label: "Milk Yield",
        value: `${m.quantityLitres} L`,
        date: m.recordDate,
        source: "milk" as const,
      })),
    ];

    let draftReply = "";
    if (milk.length === 0) {
      draftReply =
        lang === "gu"
          ? `${animal.name} (${animal.tagNumber}) માટે હજી સુધી દૂધનો કોઈ રેકોર્ડ નથી. દૂધના ફેરફાર જોવા માટે દરરોજની નોંધ શરૂ કરો.`
          : lang === "hi"
            ? `${animal.name} (${animal.tagNumber}) के लिए अभी तक कोई दूध उत्पादन रिकॉर्ड दर्ज नहीं है। बदलाव देखने के लिए कृपया रोज़ाना दूध दर्ज करना शुरू करें।`
            : `There are no milk production records for ${animal.name} (${animal.tagNumber}) yet. Log daily milk entries to start tracking her trend.`;
    } else if (milk.length === 1) {
      const only = milk[0];
      draftReply =
        lang === "gu"
          ? `${animal.name} માટે અત્યાર સુધી માત્ર એક દિવસની નોંધ છે: ${formatShortDate(only.recordDate)}ના રોજ ${only.quantityLitres} લિટર. દૂધમાં ફેરફારની સરખામણી કરવા ઓછામાં ઓછા બે દિવસની નોંધ જરૂરી છે.`
          : lang === "hi"
            ? `${animal.name} के लिए अभी केवल एक दिन का दूध रिकॉर्ड उपलब्ध है: ${formatShortDate(only.recordDate)} को ${only.quantityLitres} लीटर। दूध में बदलाव की तुलना करने के लिए कम से कम एक और दिन का रिकॉर्ड आवश्यक है।`
            : `Only one milk entry is recorded for ${animal.name} so far: ${only.quantityLitres} litres on ${formatShortDate(only.recordDate)}. At least two recorded days are needed before I can honestly compare whether production has changed.`;
    } else {
      const latest = milk[0];
      const previous = milk[1];
      const delta =
        Math.round((latest.quantityLitres - previous.quantityLitres) * 100) /
        100;
      const avg =
        Math.round(
          (milk.reduce((s, r) => s + r.quantityLitres, 0) / milk.length) * 10
        ) / 10;

      const directionEn =
        delta > 0
          ? `up by ${delta} L`
          : delta < 0
            ? `down by ${Math.abs(delta)} L`
            : "unchanged";
      const directionHi =
        delta > 0
          ? `${delta} લીટર વધુ`
          : delta < 0
            ? `${Math.abs(delta)} લીટર ઓછું`
            : "સમાન";

      draftReply =
        lang === "gu"
          ? `${animal.name}નું તાજેતરનું દૂધ ઉત્પાદન ${formatShortDate(latest.recordDate)}ના રોજ ${latest.quantityLitres} લિટર છે. અગાઉની નોંધ (${formatShortDate(previous.recordDate)}: ${previous.quantityLitres} લિટર)ની સરખામણીએ તે ${directionHi} છે. ${milk.length} નોંધાયેલા દિવસોની સરેરાશ ${avg} લિટર પ્રતિ દિવસ છે.`
          : lang === "hi"
            ? `${animal.name} का ताज़ा दूध रिकॉर्ड ${formatShortDate(latest.recordDate)} को ${latest.quantityLitres} लीटर है, जो पिछले रिकॉर्ड (${formatShortDate(previous.recordDate)}: ${previous.quantityLitres} लीटर) की तुलना में ${directionHi} है। कुल ${milk.length} दर्ज दिनों का औसत ${avg} लीटर है।`
            : `${animal.name}'s latest milk yield is ${latest.quantityLitres} L on ${formatShortDate(latest.recordDate)}, which is ${directionEn} compared to her previous entry of ${previous.quantityLitres} L on ${formatShortDate(previous.recordDate)}. Across ${milk.length} recorded days, her average is ${avg} L/day.`;
    }

    const enhanced = await enhanceGroundedReply({
      userMessage: parsed.normalized,
      draftReply,
      facts,
      language: lang,
      safetyNotice: null,
    });

    return {
      reply: enhanced.reply,
      language: lang,
      cleanedTranscript,
      intent: "query_milk_trend",
      matchedAnimal: animal,
      facts,
      pendingAction: null,
      safetyNotice: null,
      aiMode: enhanced.mode,
    };
  }

  // 6. QUERY HEALTH HISTORY
  if (parsed.intent === "query_health" && animal) {
    const records = await listHealthRecordsAsync({ animalId: animal.id, limit: 5 }, params.farmId);
    const facts: AssistantFact[] = [
      {
        label: "Animal",
        value: `${animal.name} (${animal.tagNumber})`,
        source: "animal",
      },
      ...records.map((h) => ({
        label: h.category,
        value: h.description,
        date: h.recordDate,
        source: "health" as const,
      })),
    ];

    const draftReply =
      records.length === 0
        ? lang === "hi"
          ? `${animal.name} (${animal.tagNumber}) के लिए अभी कोई स्वास्थ्य रिकॉर्ड दर्ज नहीं है।`
          : `No health records have been logged for ${animal.name} (${animal.tagNumber}) yet.`
        : lang === "hi"
          ? `${animal.name} के हाल के ${records.length} स्वास्थ्य रिकॉर्ड: ${records
              .map((h) => `${formatShortDate(h.recordDate)} को ${h.description}`)
              .join("; ")}।`
          : `${animal.name} has ${records.length} recent health entries. Most recent (${formatShortDate(records[0].recordDate)}, ${records[0].category}): "${records[0].description}".`;

    const safetyNotice = records.some((h) => h.isSerious)
      ? getVetSafetyNotice(lang)
      : null;

    const enhanced = await enhanceGroundedReply({
      userMessage: parsed.normalized,
      draftReply,
      facts,
      language: lang,
      safetyNotice,
    });

    return {
      reply: enhanced.reply,
      language: lang,
      cleanedTranscript,
      intent: "query_health",
      matchedAnimal: animal,
      facts,
      pendingAction: null,
      safetyNotice,
      aiMode: enhanced.mode,
    };
  }

  // 7. QUERY REMINDERS
  if (parsed.intent === "query_reminders") {
    const reminders = await listRemindersAsync({
      animalId: animal?.id,
      status: "pending",
    }, params.farmId);
    const overdue = reminders.filter((r) => r.dueDate < today);
    const facts: AssistantFact[] = reminders.slice(0, 6).map((r) => ({
      label: r.dueDate < today ? "Overdue Task" : r.category,
      value: `${r.animalName}: ${r.title}`,
      date: r.dueDate,
      source: "reminder",
    }));

    const draftReply =
      reminders.length === 0
        ? lang === "hi"
          ? animal
            ? `${animal.name} के लिए कोई लंबित रिमाइंडर नहीं है।`
            : "अभी फार्म पर कोई लंबित रिमाइंडर नहीं है।"
          : animal
            ? `There are no pending care reminders for ${animal.name}.`
            : "There are no pending care reminders across the farm."
        : lang === "hi"
          ? `कुल ${reminders.length} लंबित देखभाल कार्य हैं${overdue.length ? ` (जिनमें ${overdue.length} समय से पहले के हैं)` : ""}। अगला कार्य: ${reminders[0].animalName} — ${reminders[0].title} (${formatShortDate(reminders[0].dueDate)})।`
          : `You have ${reminders.length} pending care ${reminders.length === 1 ? "task" : "tasks"}${overdue.length ? `, including ${overdue.length} overdue` : ""}. Next up: ${reminders[0].title} for ${reminders[0].animalName} on ${formatShortDate(reminders[0].dueDate)}.`;

    const enhanced = await enhanceGroundedReply({
      userMessage: parsed.normalized,
      draftReply,
      facts,
      language: lang,
      safetyNotice: null,
    });

    return {
      reply: enhanced.reply,
      language: lang,
      cleanedTranscript,
      intent: "query_reminders",
      matchedAnimal: animal,
      facts,
      pendingAction: null,
      safetyNotice: null,
      aiMode: enhanced.mode,
    };
  }

  // 8. ANIMAL SUMMARY
  if (parsed.intent === "query_animal_summary" && animal) {
    const facts = buildAnimalFacts(animal);
    const pendingCount = await listRemindersAsync({
      animalId: animal.id,
      status: "pending",
    }, params.farmId).length;
    const milk = await listMilkRecordsAsync({ animalId: animal.id, limit: 1 }, params.farmId);
    const health = await listHealthRecordsAsync({ animalId: animal.id, limit: 1 }, params.farmId);

    const draftReply =
      lang === "hi"
        ? `${animal.name} (${animal.tagNumber}, ${animal.breed || animal.species}) के वर्तमान रिकॉर्ड: ${
            milk[0]
              ? `ताज़ा दूध ${milk[0].quantityLitres} लीटर (${formatShortDate(milk[0].recordDate)})`
              : "अभी कोई दूध रिकॉर्ड नहीं"
          }, ${
            health[0]
              ? `अंतिम स्वास्थ्य नोट "${health[0].title}"`
              : "कोई स्वास्थ्य समस्या दर्ज नहीं"
          }, और ${pendingCount} लंबित रिमाइंडर।`
        : `${animal.name} (${animal.tagNumber}, ${animal.breed || animal.species}): ${
            milk[0]
              ? `latest milk yield is ${milk[0].quantityLitres} L on ${formatShortDate(milk[0].recordDate)}`
              : "no milk entries yet"
          }, ${
            health[0]
              ? `most recent health note is "${health[0].title}" (${formatShortDate(health[0].recordDate)})`
              : "no health observations logged"
          }, and ${pendingCount} pending care ${pendingCount === 1 ? "task" : "tasks"}.`;

    const enhanced = await enhanceGroundedReply({
      userMessage: parsed.normalized,
      draftReply,
      facts,
      language: lang,
      safetyNotice: null,
    });

    return {
      reply: enhanced.reply,
      language: lang,
      cleanedTranscript,
      intent: "query_animal_summary",
      matchedAnimal: animal,
      facts,
      pendingAction: null,
      safetyNotice: null,
      aiMode: enhanced.mode,
    };
  }

  // 9. HELP / CLARIFY
  const reply =
    lang === "gu"
      ? `તમે બોલીને અથવા લખીને દૂધની નોંધ કરી શકો છો ("ગૌરીએ આજે 8 લિટર દૂધ આપ્યું"), અથવા જૂના દૂધના રેકોર્ડ વિશે પૂછી શકો છો. ઉદાહરણ તરીકે, "ગૌરીએ ગયા અઠવાડિયે કેટલું દૂધ આપ્યું?"`
      : lang === "hi"
        ? `आप मुझसे बोलकर या लिखकर दूध दर्ज करवा सकते हैं ("गौरी ने आज 8 लीटर दूध दिया") या पुराने दूध के रिकॉर्ड पूछ सकते हैं। जैसे, "गौरी ने पिछले हफ़्ते कितना दूध दिया?"`
        : `You can speak or type to record milk ("Gauri gave 8 litres of milk today") or ask about past milk records. For example, "How much milk did Gauri give last week?"` ;

  return {
    reply,
    language: lang,
    cleanedTranscript,
    intent: parsed.intent,
    matchedAnimal: animal,
    facts: animal ? buildAnimalFacts(animal) : [],
    pendingAction: null,
    safetyNotice: null,
    aiMode: detectedAiMode,
  };
}

export async function executeConfirmedAssistantAction(params: {
  action: PendingAssistantAction;
  language: LanguageCode;
  replaceExisting?: boolean;
  farmId: string;
}): Promise<AssistantResponse> {
  const { action, language } = params;
  const animal = await getAnimalByIdAsync(action.animalId, params.farmId);
  if (!animal) {
    return {
      reply:
        language === "hi"
          ? "चयनित पशु डेटाबेस में नहीं मिला।"
          : "The selected animal could not be found in the database.",
      language,
      intent: "clarify",
      matchedAnimal: null,
      facts: [],
      pendingAction: null,
      safetyNotice: null,
      aiMode: getActiveAiMode(),
      executed: false,
    };
  }

  if (action.type === "log_health") {
    const description = action.description?.trim() || action.title?.trim() || action.summary;
    const title = action.title?.trim() || description.slice(0, 72);
    const isSerious =
      Boolean(action.isSerious) ||
      action.category === "Symptoms" ||
      detectSeriousSymptom(`${title} ${description}`);

    const saved = await createHealthRecordAsync({
      animalId: animal.id,
      recordDate: action.date,
      category: (action.category as HealthCategory) || "General Observation",
      title,
      description,
      isSerious,
      vetName: null,
    }, params.farmId);
    if (!saved) {
      return {
        reply: language === "hi" ? "चयनित पशु नहीं मिला।" : "The selected animal could not be found in this farm.",
        language, intent: "clarify", matchedAnimal: null, facts: [], pendingAction: null,
        safetyNotice: null, aiMode: getActiveAiMode(), executed: false,
      };
    }

    const safetyNotice = saved.isSerious ? getVetSafetyNotice(language) : null;

    return {
      reply:
        language === "hi"
          ? `${animal.name} (${animal.tagNumber}) का स्वास्थ्य अवलोकन ${formatShortDate(saved.recordDate)} के लिए सुरक्षित सहेज दिया गया है।`
          : `Saved to ${animal.name}'s health journal for ${formatShortDate(saved.recordDate)}: "${saved.description}".`,
      language,
      intent: "log_health",
      matchedAnimal: animal,
      facts: [
        {
          label: `Saved · ${saved.category}`,
          value: saved.description,
          date: saved.recordDate,
          source: "health",
        },
      ],
      pendingAction: null,
      safetyNotice,
      aiMode: getActiveAiMode(),
      executed: true,
    };
  }

  if (action.type === "log_milk" && action.quantityLitres) {
    const outcome = await recordDailyMilkAsync({
      animalId: animal.id,
      recordDate: action.date,
      quantityLitres: action.quantityLitres,
      notes: action.notes ?? "Logged via Voice Companion",
      replaceExisting: Boolean(
        params.replaceExisting || action.existingMilkRecord
      ),
    }, params.farmId);

    if (outcome.status === "conflict") {
      return {
        reply:
          language === "hi"
            ? `${animal.name} के लिए ${formatShortDate(action.date)} को पहले से ${outcome.existing.quantityLitres} लीटर दर्ज है। बदलने के लिए फिर से पुष्टि करें।`
            : `${animal.name} already has ${outcome.existing.quantityLitres} L recorded for ${formatShortDate(action.date)}. Confirm to replace it.`,
        language,
        intent: "log_milk",
        matchedAnimal: animal,
        facts: [
          {
            label: "Existing Milk Record",
            value: `${outcome.existing.quantityLitres} L`,
            date: outcome.existing.recordDate,
            source: "milk",
          },
        ],
        pendingAction: { ...action, existingMilkRecord: outcome.existing },
        safetyNotice: null,
        aiMode: getActiveAiMode(),
        executed: false,
      };
    }

    if (outcome.status === "not_found") {
      return {
        reply: outcome.error,
        language,
        intent: "clarify",
        matchedAnimal: null,
        facts: [],
        pendingAction: null,
        safetyNotice: null,
        aiMode: getActiveAiMode(),
        executed: false,
      };
    }

    const verbEn = outcome.status === "updated" ? "Updated" : "Recorded";
    const verbHi = outcome.status === "updated" ? "अपडेट किया गया" : "दर्ज किया गया";

    return {
      reply:
        language === "hi"
          ? `${animal.name} (${animal.tagNumber}) के लिए ${formatShortDate(outcome.record.recordDate)} को ${outcome.record.quantityLitres} लीटर दूध ${verbHi}।`
          : `${verbEn} ${outcome.record.quantityLitres} litres of milk for ${animal.name} (${animal.tagNumber}) on ${formatShortDate(outcome.record.recordDate)}.`,
      language,
      intent: "log_milk",
      matchedAnimal: animal,
      facts: [
        {
          label: outcome.status === "updated" ? "Updated Milk" : "Saved Milk",
          value: `${outcome.record.quantityLitres} L`,
          date: outcome.record.recordDate,
          source: "milk",
        },
      ],
      pendingAction: null,
      safetyNotice: null,
      aiMode: getActiveAiMode(),
      executed: true,
    };
  }

  if (action.type === "create_reminder") {
    const saved = await createReminderAsync({
      animalId: animal.id,
      title: action.title?.trim() || action.summary,
      category: (action.category as ReminderCategory) || "General Care",
      dueDate: action.date,
      notes: action.notes ?? null,
    }, params.farmId);
    if (!saved) {
      return {
        reply: language === "hi" ? "चयनित पशु नहीं मिला।" : "The selected animal could not be found in this farm.",
        language, intent: "clarify", matchedAnimal: null, facts: [], pendingAction: null,
        safetyNotice: null, aiMode: getActiveAiMode(), executed: false,
      };
    }

    return {
      reply:
        language === "hi"
          ? `${animal.name} के लिए ${formatShortDate(saved.dueDate)} का रिमाइंडर "${saved.title}" सहेज दिया गया है।`
          : `Scheduled reminder for ${animal.name} (${animal.tagNumber}) on ${formatShortDate(saved.dueDate)}: "${saved.title}".`,
      language,
      intent: "create_reminder",
      matchedAnimal: animal,
      facts: [
        {
          label: `Scheduled · ${saved.category}`,
          value: saved.title,
          date: saved.dueDate,
          source: "reminder",
        },
      ],
      pendingAction: null,
      safetyNotice: null,
      aiMode: getActiveAiMode(),
      executed: true,
    };
  }

  return {
    reply:
      language === "hi"
        ? "इस क्रिया की पुष्टि नहीं की जा सकी।"
        : "Unable to confirm that action.",
    language,
    intent: "clarify",
    matchedAnimal: animal,
    facts: [],
    pendingAction: null,
    safetyNotice: null,
    aiMode: getActiveAiMode(),
    executed: false,
  };
}
