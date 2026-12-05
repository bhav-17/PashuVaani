import { badRequest, serverError } from "@/lib/http";
import { LANGUAGES, normalizeLanguageCode } from "@/lib/languages";
import { resetCircuitBreaker, getCircuitBreakerState } from "@/lib/assistant/ai-provider";
import type { LanguageCode } from "@/types/animal";
import { requireFarmPermission } from "@/lib/auth/guards";

export const runtime = "nodejs";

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
    const auth = await requireFarmPermission("assistant:use");
    if (!auth.ok) return auth.response;
    const body = (await request.json()) as Record<string, unknown>;
    const text = typeof body.text === "string" ? body.text.trim() : "";
    const language = normalizeLanguageCode(body.language);

    if (!text) return badRequest("Speech text is required.");
    if (text.length > 4000) return badRequest("Speech text is too long.");

    const audio = await synthesizeWithOpenAI(text, language);
    if (!audio) {
      return Response.json(
        { available: false, provider: "browser-speech", circuitBreaker: getCircuitBreakerState() },
        { status: 503 }
      );
    }

    return new Response(new Uint8Array(audio), {
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "no-store",
        "X-PashuVaani-Voice": "openai-tts",
      },
    });
  } catch (error) {
    return serverError(error, "Speech synthesis failed.");
  }
}
