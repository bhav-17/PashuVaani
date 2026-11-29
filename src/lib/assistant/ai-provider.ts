import { isValidISODate } from "@/lib/dates";
import { LANGUAGES, normalizeLanguageCode } from "@/lib/languages";
import {
  HEALTH_CATEGORIES,
  REMINDER_CATEGORIES,
  SUPPORTED_LANGUAGE_CODES,
  type Animal,
  type AssistantFact,
  type HealthCategory,
  type LanguageCode,
  type ReminderCategory,
} from "@/types/animal";

export type AiMode = "local-nlu" | "openai" | "gemini";

const COOLDOWN_MS = 5 * 60 * 1000; // 5 minutes cooldown after auth/quota/network failure
let openAiBlockedUntil = 0;
let geminiBlockedUntil = 0;
let googleSpeechBlockedUntil = 0;
let openAiVerifiedHealthy: boolean | null = null;
let geminiVerifiedHealthy: boolean | null = null;

export function markOpenAiUnavailable(cooldownMs = COOLDOWN_MS) {
  openAiBlockedUntil = Date.now() + cooldownMs;
  openAiVerifiedHealthy = false;
}

export function markOpenAiHealthy() {
  openAiBlockedUntil = 0;
  openAiVerifiedHealthy = true;
}

export function markGeminiUnavailable(cooldownMs = COOLDOWN_MS) {
  geminiBlockedUntil = Date.now() + cooldownMs;
  geminiVerifiedHealthy = false;
}

export function markGeminiHealthy() {
  geminiBlockedUntil = 0;
  geminiVerifiedHealthy = true;
}

export function markGoogleSpeechUnavailable(cooldownMs = COOLDOWN_MS) {
  googleSpeechBlockedUntil = Date.now() + cooldownMs;
}

export function isOpenAiUsable(): boolean {
  return (
    Boolean(process.env.OPENAI_API_KEY?.trim()) &&
    Date.now() >= openAiBlockedUntil
  );
}

export function isGeminiUsable(): boolean {
  const key = process.env.GEMINI_API_KEY?.trim();
  return (
    Boolean(key && key.startsWith("AIza")) && Date.now() >= geminiBlockedUntil
  );
}

export function isGoogleCloudSpeechUsable(): boolean {
  return (
    Boolean(process.env.GOOGLE_CLOUD_SPEECH_API_KEY?.trim()) &&
    Date.now() >= googleSpeechBlockedUntil
  );
}

export function isLlmAssistEnabled(): boolean {
  const hasProviderKey = Boolean(
    process.env.OPENAI_API_KEY?.trim() || process.env.GEMINI_API_KEY?.trim()
  );
  // Provider credentials opt into smarter intent repair and grounded phrasing.
  // Set the flag to false to keep all understanding local and avoid API usage.
  return (
    process.env.PASHUVAANI_ENABLE_GPT_ASSIST === "true" ||
    (hasProviderKey && process.env.PASHUVAANI_ENABLE_GPT_ASSIST !== "false")
  );
}

export function getActiveAiMode(): AiMode {
  if (!isLlmAssistEnabled()) return "local-nlu";
  if (isOpenAiUsable()) return "openai";
  if (isGeminiUsable()) return "gemini";
  return "local-nlu";
}

export type TranscriptionEngine =
  | "google-cloud-stt"
  | "gemini-audio"
  | "openai-transcribe"
  | "browser-speech";

export function getBestTranscriptionEngine(): TranscriptionEngine {
  if (isGoogleCloudSpeechUsable()) return "google-cloud-stt";
  if (isGeminiUsable() && geminiVerifiedHealthy !== false) return "gemini-audio";
  if (isOpenAiUsable() && openAiVerifiedHealthy !== false)
    return "openai-transcribe";
  return "browser-speech";
}

export function isOpenAiTranscriptionAvailable(): boolean {
  return getBestTranscriptionEngine() !== "browser-speech";
}

export interface LlmStructuredIntent {
  cleanedTranscript: string;
  language: LanguageCode;
  intent:
    | "log_health"
    | "log_milk"
    | "create_reminder"
    | "query_today"
    | "query_health"
    | "query_milk_trend"
    | "query_reminders"
    | "query_animal_summary"
    | "clarify"
    | "help";
  animalId: number | null;
  date: string;
  quantityLitres: number | null;
  healthCategory: HealthCategory;
  reminderCategory: ReminderCategory;
  title: string;
  description: string;
  isSerious: boolean;
  mode: AiMode;
}

const VALID_INTENTS = new Set<LlmStructuredIntent["intent"]>([
  "log_health",
  "log_milk",
  "create_reminder",
  "query_today",
  "query_health",
  "query_milk_trend",
  "query_reminders",
  "query_animal_summary",
  "clarify",
  "help",
]);

async function callOpenAiText(
  systemPrompt: string,
  userPrompt: string,
  jsonMode = false
): Promise<string | null> {
  if (!isOpenAiUsable()) return null;
  const apiKey = process.env.OPENAI_API_KEY!.trim();
  const baseUrl = (
    process.env.OPENAI_BASE_URL?.trim() || "https://api.openai.com/v1"
  ).replace(/\/$/, "");
  const model = process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini";

  try {
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.1,
        ...(jsonMode ? { response_format: { type: "json_object" } } : {}),
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
      }),
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) {
      // Trip circuit breaker so subsequent voice turns stay instant on offline NLU
      if (res.status === 401 || res.status === 403 || res.status === 429) {
        markOpenAiUnavailable();
      } else {
        markOpenAiUnavailable(60_000);
      }
      return null;
    }
    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = json.choices?.[0]?.message?.content?.trim() ?? null;
    if (text) markOpenAiHealthy();
    return text;
  } catch {
    markOpenAiUnavailable(60_000);
    return null;
  }
}

async function callGeminiText(
  systemPrompt: string,
  userPrompt: string,
  jsonMode = false
): Promise<string | null> {
  if (!isGeminiUsable()) return null;
  const apiKey = process.env.GEMINI_API_KEY!.trim();
  const model = process.env.GEMINI_MODEL?.trim() || "gemini-2.0-flash";

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model
      )}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: "user", parts: [{ text: userPrompt }] }],
          generationConfig: {
            temperature: 0.1,
            ...(jsonMode ? { responseMimeType: "application/json" } : {}),
          },
        }),
        signal: AbortSignal.timeout(4500),
      }
    );
    if (!res.ok) {
      if (
        res.status === 400 ||
        res.status === 401 ||
        res.status === 403 ||
        res.status === 429
      ) {
        markGeminiUnavailable();
      } else {
        markGeminiUnavailable(60_000);
      }
      return null;
    }
    const json = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    return json.candidates?.[0]?.content?.parts?.[0]?.text?.trim() ?? null;
  } catch {
    markGeminiUnavailable(60_000);
    return null;
  }
}

async function callBestAvailableLlm(
  systemPrompt: string,
  userPrompt: string,
  jsonMode = false
): Promise<{ text: string; mode: AiMode } | null> {
  if (!isLlmAssistEnabled()) return null;
  if (isOpenAiUsable()) {
    const text = await callOpenAiText(systemPrompt, userPrompt, jsonMode);
    if (text) return { text, mode: "openai" };
  }
  if (isGeminiUsable()) {
    const text = await callGeminiText(systemPrompt, userPrompt, jsonMode);
    if (text) return { text, mode: "gemini" };
  }
  return null;
}

export async function extractStructuredIntentWithLLM(params: {
  rawMessage: string;
  alternatives?: string[];
  animals: Animal[];
  today: string;
  preferredLanguage: LanguageCode;
  focusAnimalId?: number;
}): Promise<LlmStructuredIntent | null> {
  if (getActiveAiMode() === "local-nlu") return null;

  const herdList = params.animals.map((a) => ({
    id: a.id,
    name: a.name,
    tagNumber: a.tagNumber,
    species: a.species,
    breed: a.breed,
  }));

    const systemPrompt = [
    "You are the speech-understanding NLU layer for PashuVaani, an Indian dairy & livestock farm companion.",
    "Farmers speak in English, Hindi, Gujarati, other Indian languages, or mixed Hinglish. Detect the actual language of the transcript; preferredLanguage is only a fallback when the language is genuinely ambiguous. Never translate the cleaned transcript into another language. Keep cleanedTranscript and the final reply in the farmer's detected language. Speech-to-text often mishears farm words (e.g., 'Gory'/'Glory'/'Gowri' -> 'Gauri', 'ate leaders' -> '8 litres', 'the warming' -> 'deworming', 'vacation' -> 'vaccination', 'father' -> 'fodder').",
    "Repair obvious speech-to-text spelling errors using ONLY the registered animals list below, and return STRICT JSON with these keys:",
    `{
  "cleanedTranscript": "corrected sentence in the farmer's language",
  "language": one of ${JSON.stringify(SUPPORTED_LANGUAGE_CODES)},
  "intent": "log_health" | "log_milk" | "create_reminder" | "query_today" | "query_health" | "query_milk_trend" | "query_reminders" | "query_animal_summary" | "clarify" | "help",
  "animalId": number or null (MUST be an id from the registered animals list, or null),
  "date": "YYYY-MM-DD" (resolve today/tomorrow/yesterday/kal/parso relative to today),
  "quantityLitres": number or null (for log_milk, between 0.1 and 120),
  "healthCategory": one of ${JSON.stringify(HEALTH_CATEGORIES)},
  "reminderCategory": one of ${JSON.stringify(REMINDER_CATEGORIES)},
  "title": "concise title for health note or reminder",
  "description": "clear corrected description for health note or reminder",
  "isSerious": boolean (true for fever, not eating, swelling, mastitis, bleeding, bloat, diarrhea, weakness, limping)
}`,
    "Rules:",
    "- Never invent facts, diagnoses, or prescriptions.",
    "- CRITICAL: If focusAnimalId is provided, ALWAYS assign animalId = focusAnimalId UNLESS the farmer clearly and explicitly names a DIFFERENT registered animal by name or ear tag.",
    "- If focusAnimalId is null and the farmer mentions a sound-alike of a registered animal name, map it to that animal's id.",
    "- If focusAnimalId is null and no animal is named and herd has only 1 animal, use that animal.",
    "- Return ONLY valid JSON.",
  ].join("\n");

  const userPrompt = JSON.stringify({
    today: params.today,
    preferredLanguage: params.preferredLanguage,
    focusAnimalId: params.focusAnimalId ?? null,
    registeredAnimals: herdList,
    transcript: params.rawMessage,
    speechAlternatives: params.alternatives?.slice(0, 5) ?? [],
  });

  const result = await callBestAvailableLlm(systemPrompt, userPrompt, true);
  if (!result) return null;

  try {
    const cleanedJson = result.text
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();
    const parsed = JSON.parse(cleanedJson) as Record<string, unknown>;

    const intent = parsed.intent as LlmStructuredIntent["intent"];
    if (!VALID_INTENTS.has(intent)) return null;

    const validIds = new Set(params.animals.map((a) => a.id));
    const animalId =
      typeof parsed.animalId === "number" && validIds.has(parsed.animalId)
        ? parsed.animalId
        : null;

    const date =
      typeof parsed.date === "string" && isValidISODate(parsed.date)
        ? parsed.date
        : params.today;

    const qty =
      typeof parsed.quantityLitres === "number" &&
      Number.isFinite(parsed.quantityLitres) &&
      parsed.quantityLitres > 0 &&
      parsed.quantityLitres <= 120
        ? Math.round(parsed.quantityLitres * 100) / 100
        : null;

    const healthCategory = HEALTH_CATEGORIES.includes(
      parsed.healthCategory as HealthCategory
    )
      ? (parsed.healthCategory as HealthCategory)
      : "General Observation";

    const reminderCategory = REMINDER_CATEGORIES.includes(
      parsed.reminderCategory as ReminderCategory
    )
      ? (parsed.reminderCategory as ReminderCategory)
      : "General Care";

    const cleanedTranscript =
      typeof parsed.cleanedTranscript === "string" &&
      parsed.cleanedTranscript.trim()
        ? parsed.cleanedTranscript.trim()
        : params.rawMessage;

    const language: LanguageCode = normalizeLanguageCode(
      parsed.language ?? params.preferredLanguage
    );

    return {
      cleanedTranscript,
      language,
      intent,
      animalId,
      date,
      quantityLitres: qty,
      healthCategory,
      reminderCategory,
      title:
        typeof parsed.title === "string" && parsed.title.trim()
          ? parsed.title.trim()
          : cleanedTranscript.slice(0, 72),
      description:
        typeof parsed.description === "string" && parsed.description.trim()
          ? parsed.description.trim()
          : cleanedTranscript,
      isSerious: Boolean(parsed.isSerious),
      mode: result.mode,
    };
  } catch {
    return null;
  }
}

export async function enhanceGroundedReply(params: {
  userMessage: string;
  draftReply: string;
  facts: AssistantFact[];
  language: LanguageCode;
  safetyNotice: string | null;
}): Promise<{ reply: string; mode: AiMode }> {
  if (getActiveAiMode() === "local-nlu") {
    return { reply: params.draftReply, mode: "local-nlu" };
  }

  const factsSummary = params.facts.length
    ? params.facts
        .map((f) => `- ${f.label}: ${f.value}${f.date ? ` (${f.date})` : ""}`)
        .join("\n")
    : "- No existing matching records in SQLite.";

  const systemPrompt = [
    "You are PashuVaani, a calm, warm, trustworthy livestock care companion for Indian farmers.",
    "STRICT RULES:",
    "1. Never invent any historical dates, milk figures, health observations, or diagnoses.",
    "2. Never prescribe medications or dosages.",
    "3. Only rely on the verified database facts provided below.",
    "4. Keep replies concise (2-3 clear sentences), warm, and natural to hear aloud.",
    `5. Respond naturally in simple conversational ${LANGUAGES[params.language].promptName}.`,
  ].join("\n");

  const userPrompt = [
    `Farmer said: "${params.userMessage}"`,
    `Verified database facts:\n${factsSummary}`,
    `Baseline grounded draft:\n${params.draftReply}`,
    params.safetyNotice
      ? `Safety guidance to preserve: ${params.safetyNotice}`
      : "",
    "Rewrite the baseline draft cleanly while preserving every factual number and boundary.",
  ]
    .filter(Boolean)
    .join("\n\n");

  const result = await callBestAvailableLlm(systemPrompt, userPrompt, false);
  if (result) {
    return { reply: result.text, mode: result.mode };
  }
  return { reply: params.draftReply, mode: "local-nlu" };
}
