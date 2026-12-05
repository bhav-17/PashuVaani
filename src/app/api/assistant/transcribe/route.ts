import {
  getBestTranscriptionEngine,
  isOpenAiUsable,
  markOpenAiHealthy,
  markOpenAiUnavailable,
  resetCircuitBreaker,
  getCircuitBreakerState,
} from "@/lib/assistant/ai-provider";
import { badRequest, ok, serverError } from "@/lib/http";
import { normalizeLanguageCode } from "@/lib/languages";
import { listAnimalsAsync } from "@/lib/repositories/animals-repository";
import type { LanguageCode } from "@/types/animal";
import { requireFarmPermission } from "@/lib/auth/guards";

export const runtime = "nodejs";

async function buildFarmGlossary(focusAnimalId: number | undefined, farmId: string): Promise<{
  prompt: string;
  phrases: string[];
}> {
  const animals = await listAnimalsAsync(undefined, farmId);
  const ordered = focusAnimalId
    ? [
        ...animals.filter((a) => a.id === focusAnimalId),
        ...animals.filter((a) => a.id !== focusAnimalId),
      ]
    : animals;

  const focused = focusAnimalId
    ? animals.find((a) => a.id === focusAnimalId)
    : null;

  const herdSummary = ordered
    .slice(0, 30)
    .map((a) => `${a.name} (${a.tagNumber}, ${a.breed || a.species})`)
    .join(", ");

  const phrases = [
    ...ordered.slice(0, 25).flatMap((a) => [a.name, a.tagNumber, a.breed].filter(Boolean)),
    "litres",
    "milk",
    "fodder",
    "vaccination",
    "deworming",
    "mastitis",
    "veterinary checkup",
    "दूध",
    "लीटर",
    "चारा",
    "बुखार",
    "टीकाकरण",
    "દૂધ",
    "લિટર",
    "આજે",
    "ગઈકાલે",
    "ગયા અઠવાડિયે",
    "કેટલું",
    "આપ્યું",
    "ચારો",
    "તાવ",
    "ડૉક્ટર",
    "રસીકરણ",
    "doodh",
    "litre",
    "aaje",
    "gaikale",
    "ketlu",
    "aapyu",
  ];

  const prompt = [
    "PashuVaani Indian livestock & dairy farm voice note.",
    "Transcribe exactly what the speaker said. Detect the spoken language from audio; do not infer language from the speaker's accent or from the UI language.",
    "Preserve English words in Latin script even when spoken with an Indian accent. Do not transliterate English phrases into Devanagari or Gujarati script. Use Devanagari only for words actually spoken in Hindi and Gujarati script only for words actually spoken in Gujarati.",
    "Registered animal names are proper nouns and must be transcribed exactly as listed below, not translated or replaced with similar-sounding common words.",
    focused
      ? `Currently focused animal (preserve exact spelling): ${focused.name} (${focused.tagNumber}, ${focused.breed || focused.species}).`
      : "",
    ordered.length
      ? `Exact registered animal names: ${ordered.map((a) => a.name).join(", ")}.`
      : "",
    herdSummary ? `Registered animals: ${herdSummary}.` : "",
    "Common terms: litres, milk yield, fodder, vaccination, deworming, mastitis, veterinary checkup, appetite, fever, दूध, लीटर, चारा, बुखार, टीकाकरण, દૂધ, લિટર, ચારો, તાવ, રસીકરણ।",
  ]
    .filter(Boolean)
    .join(" ");

  return { prompt, phrases };
}

/**
 * OpenAI transcription (primary and only cloud speech recognizer)
 */
async function transcribeWithOpenAi(params: {
  audio: File;
  language?: LanguageCode;
  autoDetectLanguage: boolean;
  prompt: string;
}): Promise<{ ok: true; text: string; model: string } | { ok: false; status: number }> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey || !isOpenAiUsable()) return { ok: false, status: 503 };

  const baseUrl = (
    process.env.OPENAI_BASE_URL?.trim() || "https://api.openai.com/v1"
  ).replace(/\/$/, "");
  const model =
    process.env.OPENAI_TRANSCRIBE_MODEL?.trim() || "gpt-4o-transcribe";

  const attempt = async (m: string) => {
    const form = new FormData();
    form.append("file", params.audio, params.audio.name || "voice.webm");
    form.append("model", m);
    form.append("prompt", params.prompt);
    // Omitting language lets OpenAI detect the spoken language from the audio.
    if (!params.autoDetectLanguage && params.language && params.language !== "en") {
      form.append("language", params.language);
    }

    const res = await fetch(`${baseUrl}/audio/transcriptions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form,
      signal: AbortSignal.timeout(25000),
    });
    if (!res.ok) return { ok: false as const, status: res.status };
    const json = (await res.json()) as { text?: string };
    return { ok: true as const, text: json.text?.trim() ?? "", model: m };
  };

  try {
    const primary = await attempt(model);
    if (primary.ok) {
      markOpenAiHealthy();
      return primary;
    }
    if (primary.status === 404 || primary.status === 400) {
      const fb = await attempt("whisper-1");
      if (fb.ok) {
        markOpenAiHealthy();
        return fb;
      }
    }
    if (primary.status === 401 || primary.status === 403 || primary.status === 429) {
      markOpenAiUnavailable();
    } else {
      markOpenAiUnavailable(60_000);
    }
    return { ok: false, status: primary.status };
  } catch {
    markOpenAiUnavailable(60_000);
    return { ok: false, status: 0 };
  }
}

export async function GET(request: Request) {
  const auth = await requireFarmPermission("assistant:use");
  if (!auth.ok) return auth.response;
  const { searchParams } = new URL(request.url);
  const reset = searchParams.get("reset");

  if (reset === "true") {
    resetCircuitBreaker();
    return ok({
      success: true,
      message: "Circuit breaker reset successfully",
      isOpenAiUsable: true,
    });
  }

  const engine = getBestTranscriptionEngine();
  return ok({
    available: engine !== "browser-speech",
    engine,
    circuitBreaker: isOpenAiUsable() ? null : getCircuitBreakerState(),
  });
}

export async function POST(request: Request) {
  try {
    const auth = await requireFarmPermission("assistant:use");
    if (!auth.ok) return auth.response;
    const formData = await request.formData();
    const audio = formData.get("audio");
    const rawLanguage = formData.get("language");
    // Always let the audio determine its spoken language. Forcing the UI locale
    // makes mixed Hindi/English or Gujarati speech get transliterated incorrectly.
    const autoDetectLanguage = true;
    const language = normalizeLanguageCode(rawLanguage);
    const focusRaw = formData.get("focusAnimalId");
    const focusAnimalId =
      typeof focusRaw === "string" && /^\d+$/.test(focusRaw)
        ? Number.parseInt(focusRaw, 10)
        : undefined;

    if (!(audio instanceof File) || audio.size === 0) {
      return badRequest("No audio recording was received.");
    }

    if (!isOpenAiUsable()) {
      return ok(
        {
          available: false,
          reason: "openai_not_configured",
          error: "OpenAI is not configured. Switched to browser voice fallback.",
          circuitBreaker: getCircuitBreakerState(),
        },
        503
      );
    }

    const { prompt } = await buildFarmGlossary(focusAnimalId, auth.context.farm.id);
    const transcription = await transcribeWithOpenAi({
      audio,
      language,
      autoDetectLanguage,
      prompt,
    });

    if (transcription.ok && transcription.text) {
      return ok({
        text: transcription.text,
        model: transcription.model,
        provider: "openai",
        available: true,
      });
    }

    return ok(
      {
        available: false,
        reason: "openai_transcription_failed",
        error: "OpenAI transcription is temporarily unavailable. Please try again or use browser voice.",
        circuitBreaker: getCircuitBreakerState(),
      },
      503
    );
  } catch (err) {
    return serverError(err, "Transcription failed.");
  }
}
