import {
  getBestTranscriptionEngine,
  isGeminiUsable,
  isGoogleCloudSpeechUsable,
  isOpenAiUsable,
  markGeminiHealthy,
  markGeminiUnavailable,
  markGoogleSpeechUnavailable,
  markOpenAiHealthy,
  markOpenAiUnavailable,
} from "@/lib/assistant/ai-provider";
import { badRequest, ok, serverError } from "@/lib/http";
import { LANGUAGES, normalizeLanguageCode } from "@/lib/languages";
import { listAnimals } from "@/lib/repositories/farm-repository";
import type { LanguageCode } from "@/types/animal";

export const runtime = "nodejs";

function buildFarmGlossary(focusAnimalId?: number): {
  prompt: string;
  phrases: string[];
} {
  const animals = listAnimals();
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
    focused
      ? `Currently focused animal: ${focused.name} (${focused.tagNumber}, ${focused.breed || focused.species}).`
      : "",
    herdSummary ? `Registered animals: ${herdSummary}.` : "",
    "Common terms: litres, milk yield, fodder, vaccination, deworming, mastitis, veterinary checkup, appetite, fever, दूध, लीटर, चारा, बुखार, टीकाकरण, દૂધ, લિટર, ચારો, તાવ, રસીકરણ।",
  ]
    .filter(Boolean)
    .join(" ");

  return { prompt, phrases };
}

/**
 * 1. Google Cloud Speech-to-Text API (Enterprise ASR with phrase boosting + Indian language code-switching)
 */
async function transcribeWithGoogleCloudStt(params: {
  audioBuffer: Buffer;
  mimeType: string;
  language: LanguageCode;
  autoDetectLanguage: boolean;
  phrases: string[];
}): Promise<{ ok: true; text: string; model: string } | { ok: false; status: number }> {
  const apiKey = process.env.GOOGLE_CLOUD_SPEECH_API_KEY?.trim();
  if (!apiKey || !isGoogleCloudSpeechUsable()) {
    return { ok: false, status: 503 };
  }

  // Google STT supports a primary locale plus alternate locales. In auto mode,
  // prioritize the two target farmer languages and Indian English.
  const primaryLocale = params.autoDetectLanguage
    ? "hi-IN"
    : LANGUAGES[params.language].speechLocale;
  const altLocales = params.autoDetectLanguage
    ? ["gu-IN", "en-IN"]
    : Array.from(
        new Set(["en-IN", "hi-IN", "gu-IN"].filter((locale) => locale !== primaryLocale))
      );

  const encoding = params.mimeType.includes("ogg")
    ? "OGG_OPUS"
    : params.mimeType.includes("mp3")
      ? "MP3"
      : "WEBM_OPUS";

  try {
    const res = await fetch(
      `https://speech.googleapis.com/v1/speech:recognize?key=${encodeURIComponent(
        apiKey
      )}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          config: {
            encoding,
            languageCode: primaryLocale,
            alternativeLanguageCodes: altLocales,
            enableAutomaticPunctuation: true,
            // latest_short is not offered for Gujarati in Speech-to-Text V1.
            // Use the shared default model for Hindi/Gujarati auto-detection.
            model: params.autoDetectLanguage || params.language === "gu" ? "default" : "latest_short",
            speechContexts: [
              {
                phrases: params.phrases.slice(0, 100),
                boost: 15,
              },
            ],
          },
          audio: {
            content: params.audioBuffer.toString("base64"),
          },
        }),
        signal: AbortSignal.timeout(10000),
      }
    );

    if (!res.ok) {
      if (res.status === 401 || res.status === 403 || res.status === 429) {
        markGoogleSpeechUnavailable();
      }
      return { ok: false, status: res.status };
    }

    const json = (await res.json()) as {
      results?: Array<{
        alternatives?: Array<{ transcript?: string }>;
      }>;
    };
    const text = (json.results ?? [])
      .map((r) => r.alternatives?.[0]?.transcript?.trim() ?? "")
      .filter(Boolean)
      .join(" ")
      .trim();

    return { ok: true, text, model: "google-cloud-stt" };
  } catch {
    markGoogleSpeechUnavailable(60_000);
    return { ok: false, status: 0 };
  }
}

/**
 * 2. Google Gemini Native Multimodal Audio (Flagship Indian English / Hindi / Regional / Hinglish recognition)
 */
async function transcribeWithGeminiAudio(params: {
  audioBuffer: Buffer;
  mimeType: string;
  language: LanguageCode;
  autoDetectLanguage: boolean;
  glossaryPrompt: string;
}): Promise<{ ok: true; text: string; model: string } | { ok: false; status: number }> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || !isGeminiUsable()) {
    return { ok: false, status: 503 };
  }

  const model = process.env.GEMINI_MODEL?.trim() || "gemini-2.0-flash";
  const cleanMime = params.mimeType.split(";")[0] || "audio/webm";
  const langName = LANGUAGES[params.language].promptName;

  const instruction = [
    "Transcribe the spoken farmer audio accurately into text.",
    params.autoDetectLanguage
      ? "Detect the language actually spoken (Hindi, Gujarati, or Indian English). Do not translate it; preserve the original language and natural code-switching."
      : `Preferred language context: ${langName} (also preserve mixed Hinglish or Indian English naturally).`,
    params.glossaryPrompt,
    "Rules:",
    "- Output ONLY the exact spoken transcript, with zero commentary, quotes, or markdown.",
    "- Correctly spell registered animal names from the glossary when spoken (e.g. Gauri, Lakshmi).",
    "- Convert spoken milk quantities into clear digits (e.g. 8 litres, 7.5 litres).",
  ].join("\n");

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model
      )}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: instruction },
                {
                  inlineData: {
                    mimeType: cleanMime,
                    data: params.audioBuffer.toString("base64"),
                  },
                },
              ],
            },
          ],
          generationConfig: { temperature: 0 },
        }),
        signal: AbortSignal.timeout(12000),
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
      }
      return { ok: false, status: res.status };
    }

    const json = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = json.candidates?.[0]?.content?.parts?.[0]?.text?.trim() ?? "";
    if (text) markGeminiHealthy();
    return { ok: true, text, model: `gemini:${model}` };
  } catch {
    markGeminiUnavailable(60_000);
    return { ok: false, status: 0 };
  }
}

/**
 * 3. OpenAI / Groq Whisper Fallback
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
    process.env.OPENAI_TRANSCRIBE_MODEL?.trim() || "gpt-4o-mini-transcribe";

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
      signal: AbortSignal.timeout(10000),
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

export async function GET() {
  const engine = getBestTranscriptionEngine();
  return ok({
    available: engine !== "browser-speech",
    engine,
  });
}

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const audio = formData.get("audio");
    const rawLanguage = formData.get("language");
    const autoDetectLanguage = rawLanguage === "auto";
    const language = normalizeLanguageCode(rawLanguage);
    const focusRaw = formData.get("focusAnimalId");
    const focusAnimalId =
      typeof focusRaw === "string" && /^\d+$/.test(focusRaw)
        ? Number.parseInt(focusRaw, 10)
        : undefined;

    if (!(audio instanceof File) || audio.size === 0) {
      return badRequest("No audio recording was received.");
    }

    const audioBuffer = Buffer.from(await audio.arrayBuffer());
    const mimeType = audio.type || "audio/webm";
    const { prompt, phrases } = buildFarmGlossary(focusAnimalId);

    // Cascade: Google Cloud STT -> Google Gemini Audio -> OpenAI/Groq Whisper
    if (isGoogleCloudSpeechUsable()) {
      const gStt = await transcribeWithGoogleCloudStt({
        audioBuffer,
        mimeType,
        language,
        autoDetectLanguage,
        phrases,
      });
      if (gStt.ok && gStt.text) {
        return ok({ text: gStt.text, model: gStt.model, available: true });
      }
    }

    if (isGeminiUsable()) {
      const gAudio = await transcribeWithGeminiAudio({
        audioBuffer,
        mimeType,
        language,
        autoDetectLanguage,
        glossaryPrompt: prompt,
      });
      if (gAudio.ok && gAudio.text) {
        return ok({ text: gAudio.text, model: gAudio.model, available: true });
      }
    }

    if (isOpenAiUsable()) {
      const oai = await transcribeWithOpenAi({
        audio,
        language,
        autoDetectLanguage,
        prompt,
      });
      if (oai.ok && oai.text) {
        return ok({ text: oai.text, model: oai.model, available: true });
      }
    }

    return ok(
      {
        available: false,
        reason: "no_cloud_provider",
        error:
          "No active cloud speech key available — switched automatically to Live Browser Voice.",
      },
      503
    );
  } catch (err) {
    return serverError(err, "Transcription failed.");
  }
}
