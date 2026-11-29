import { badRequest, serverError } from "@/lib/http";
import { LANGUAGES, normalizeLanguageCode } from "@/lib/languages";
import type { LanguageCode } from "@/types/animal";

export const runtime = "nodejs";

const GOOGLE_VOICES: Partial<Record<LanguageCode, string>> = {
  en: "en-IN-Standard-A",
  hi: "hi-IN-Standard-A",
  gu: "gu-IN-Standard-A",
};

async function synthesizeWithGoogle(text: string, language: LanguageCode) {
  const apiKey =
    process.env.GOOGLE_CLOUD_TTS_API_KEY?.trim() ||
    process.env.GOOGLE_CLOUD_SPEECH_API_KEY?.trim();
  if (!apiKey) return null;

  const voiceName = GOOGLE_VOICES[language];
  if (!voiceName) return null;

  try {
    const response = await fetch(
      `https://texttospeech.googleapis.com/v1/text:synthesize?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          input: { text },
          voice: {
            languageCode: LANGUAGES[language].speechLocale,
            name: voiceName,
          },
          audioConfig: {
            audioEncoding: "MP3",
            speakingRate: 0.96,
          },
        }),
        signal: AbortSignal.timeout(12000),
      }
    );

    if (!response.ok) return null;
    const data = (await response.json()) as { audioContent?: string };
    if (!data.audioContent) return null;
    return Buffer.from(data.audioContent, "base64");
  } catch {
    return null;
  }
}

async function synthesizeWithOpenAI(text: string, language: LanguageCode) {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) return null;

  const baseUrl = (
    process.env.OPENAI_BASE_URL?.trim() || "https://api.openai.com/v1"
  ).replace(/\/$/, "");
  const model = process.env.OPENAI_TTS_MODEL?.trim() || "gpt-4o-mini-tts";

  try {
    const response = await fetch(`${baseUrl}/audio/speech`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        voice: process.env.OPENAI_TTS_VOICE?.trim() || "coral",
        input: text,
        instructions: `Speak naturally and clearly in ${LANGUAGES[language].promptName}. Use a warm, friendly Indian conversational delivery. Do not translate or change the words.`,
        response_format: "mp3",
      }),
      signal: AbortSignal.timeout(15000),
    });

    if (!response.ok) return null;
    return Buffer.from(await response.arrayBuffer());
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const text = typeof body.text === "string" ? body.text.trim() : "";
    const language = normalizeLanguageCode(body.language);

    if (!text) return badRequest("Speech text is required.");
    if (text.length > 4000) return badRequest("Speech text is too long.");

    // Prefer Google's native Indian-language voices for Hindi/Gujarati.
    // OpenAI TTS is the fallback; browser speech remains the no-key fallback.
    let audio: Buffer | null = null;
    let provider = "google-cloud-tts";

    if (language === "hi" || language === "gu") {
      audio = await synthesizeWithGoogle(text, language);
    }
    if (!audio) {
      provider = "openai-tts";
      audio = await synthesizeWithOpenAI(text, language);
    }
    if (!audio && language !== "hi" && language !== "gu") {
      provider = "google-cloud-tts";
      audio = await synthesizeWithGoogle(text, language);
    }

    if (!audio) {
      return Response.json({ available: false, provider: "browser-speech" }, { status: 503 });
    }

    return new Response(new Uint8Array(audio), {
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "no-store",
        "X-PashuVaani-Voice": provider,
      },
    });
  } catch (error) {
    return serverError(error, "Speech synthesis failed.");
  }
}
