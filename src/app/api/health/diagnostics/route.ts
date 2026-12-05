import {
  getActiveAiMode,
  getBestTranscriptionEngine,
} from "@/lib/assistant/ai-provider";
import { getAppDatabase } from "@/lib/db/async-database";
import { getDatabaseConfig } from "@/lib/db/config";
import { requireFarmPermission } from "@/lib/auth/guards";
import { ok, serverError } from "@/lib/http";

export const runtime = "nodejs";

interface ProviderCheck {
  configured: boolean;
  status:
    | "connected"
    | "quota_exceeded"
    | "invalid_key"
    | "not_configured"
    | "error";
  model: string;
  message: string;
}

async function checkOpenAi(): Promise<ProviderCheck> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  const model = process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini";
  const baseUrl = (
    process.env.OPENAI_BASE_URL?.trim() || "https://api.openai.com/v1"
  ).replace(/\/$/, "");

  if (!apiKey) {
    return {
      configured: false,
      status: "not_configured",
      model,
      message: "No OPENAI_API_KEY set in .env.local",
    };
  }

  try {
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        max_tokens: 4,
        messages: [{ role: "user", content: "hi" }],
      }),
      signal: AbortSignal.timeout(7000),
    });

    if (res.ok) {
      return {
        configured: true,
        status: "connected",
        model,
        message: `Connected cleanly to ${model} (HD Whisper transcription also active).`,
      };
    }

    const bodyText = await res.text().catch(() => "");
    if (res.status === 429 || /quota|insufficient_quota/i.test(bodyText)) {
      return {
        configured: true,
        status: "quota_exceeded",
        model,
        message:
          "OpenAI API quota/billing limit reached (HTTP 429). Add billing credits or switch keys; Offline NLU is protecting the app.",
      };
    }
    if (res.status === 401 || res.status === 403) {
      return {
        configured: true,
        status: "invalid_key",
        model,
        message: `OpenAI rejected this key (HTTP ${res.status}). Check OPENAI_API_KEY in .env.local.`,
      };
    }
    return {
      configured: true,
      status: "error",
      model,
      message: `OpenAI returned HTTP ${res.status}. Falling back to Offline NLU.`,
    };
  } catch {
    return {
      configured: true,
      status: "error",
      model,
      message: "Could not reach OpenAI endpoint (network/timeout).",
    };
  }
}

async function checkGemini(): Promise<ProviderCheck> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const model = process.env.GEMINI_MODEL?.trim() || "gemini-2.0-flash";

  if (!apiKey) {
    return {
      configured: false,
      status: "not_configured",
      model,
      message: "No GEMINI_API_KEY set in .env.local",
    };
  }

  if (!apiKey.startsWith("AIza")) {
    return {
      configured: true,
      status: "invalid_key",
      model,
      message:
        "Key does not start with 'AIza' — Google AI Studio Gemini API keys begin with 'AIza...'.",
    };
  }

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model
      )}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: "hi" }] }],
          generationConfig: { maxOutputTokens: 4 },
        }),
        signal: AbortSignal.timeout(7000),
      }
    );

    if (res.ok) {
      return {
        configured: true,
        status: "connected",
        model,
        message: `Connected cleanly to Gemini ${model}.`,
      };
    }
    if (res.status === 429) {
      return {
        configured: true,
        status: "quota_exceeded",
        model,
        message: "Gemini rate limit or quota reached (HTTP 429).",
      };
    }
    return {
      configured: true,
      status: "invalid_key",
      model,
      message: `Gemini rejected this key or model (HTTP ${res.status}).`,
    };
  } catch {
    return {
      configured: true,
      status: "error",
      model,
      message: "Could not reach Gemini API endpoint.",
    };
  }
}

export async function GET() {
  try {
    const auth = await requireFarmPermission("settings:read");
    if (!auth.ok) return auth.response;
    const config = getDatabaseConfig();
    const row = await getAppDatabase().queryOne<{ count: number }>(
      "SELECT COUNT(*) AS count FROM animals WHERE farm_id = ?",
      [auth.context.farm.id]
    );

    const [openai, gemini] = await Promise.all([checkOpenAi(), checkGemini()]);

    const effectiveEngine =
      openai.status === "connected"
        ? `OpenAI (${openai.model})`
        : gemini.status === "connected"
          ? `Gemini (${gemini.model})`
          : "Offline Local NLU (Fuzzy + Bilingual)";

    const googleSpeechKey = process.env.GOOGLE_CLOUD_SPEECH_API_KEY?.trim();
    const googleSpeech: ProviderCheck = googleSpeechKey
      ? {
          configured: true,
          status: "connected",
          model: "latest_short + phrase-boost",
          message:
            "GOOGLE_CLOUD_SPEECH_API_KEY configured (supports 9 Indian languages with herd phrase boosting).",
        }
      : {
          configured: false,
          status: "not_configured",
          model: "latest_short",
          message:
            "Optional: set GOOGLE_CLOUD_SPEECH_API_KEY (or an AIza... GEMINI_API_KEY) for Google-grade cloud audio transcription.",
        };

    return ok({
      database: {
        status: "connected",
        provider: config.provider,
        animalsCount: Number(row?.count ?? 0),
      },
      sqlite: config.provider === "sqlite" ? { status: "connected", animalsCount: Number(row?.count ?? 0) } : null,
      configuredMode: getActiveAiMode(),
      effectiveEngine,
      speechEngine: getBestTranscriptionEngine(),
      googleSpeech,
      openai,
      gemini,
    });
  } catch (err) {
    return serverError(err);
  }
}
