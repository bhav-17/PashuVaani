"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  ArrowRight,
  Check,
  Globe,
  Mic,
  MicOff,
  Pencil,
  Send,
  ShieldAlert,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { getAnimalPhotoUrl } from "@/lib/animal-media";
import { setAppLanguage, useAppLanguage } from "@/lib/app-language";
import { formatLongDate } from "@/lib/dates";
import { formatLitres } from "@/lib/format";
import {
  getSamplePrompts,
  LANGUAGE_LIST,
  LANGUAGES,
} from "@/lib/languages";
import { playVoiceChime } from "@/lib/voice-chimes";
import {
  HEALTH_CATEGORIES,
  REMINDER_CATEGORIES,
  type Animal,
  type AssistantResponse,
  type HealthCategory,
  type LanguageCode,
  type PendingAssistantAction,
  type ReminderCategory,
  type StoredAssistantTurn,
} from "@/types/animal";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onstart: (() => void) | null;
  onspeechstart: (() => void) | null;
  onspeechend: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

interface AnimalSummaryOption {
  id: number;
  name: string;
  tagNumber: string;
  species: Animal["species"];
  breed: string;
  photoUrl: string | null;
}

interface ConversationTurn {
  id: string;
  dbTurnId?: number;
  userText: string;
  response: AssistantResponse;
  actionState?: "pending" | "confirmed" | "discarded";
  editingAction?: boolean;
}

interface VoiceAssistantPanelProps {
  focusAnimal?: Animal | null;
  variant?: "immersive" | "embedded";
  initialLanguage?: LanguageCode | "auto";
  onDataMutated?: () => void;
}

const WAVE_BARS = [
  0.34, 0.58, 0.85, 0.45, 0.96, 0.68, 0.42, 0.9, 0.76, 0.52, 0.88, 0.64, 0.4,
  0.82, 0.54, 0.36,
];

function pickSupportedAudioMime(): string {
  if (typeof MediaRecorder === "undefined") return "";
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/ogg;codecs=opus",
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return "";
}

export function VoiceAssistantPanel({
  focusAnimal = null,
  variant = "immersive",
  initialLanguage = "auto",
  onDataMutated,
}: VoiceAssistantPanelProps) {
  const { language: appLanguage } = useAppLanguage();
  const [languageOverride, setLanguageOverride] = useState<LanguageCode | "auto" | null>(null);
  const language = languageOverride ?? (initialLanguage === "auto" ? appLanguage : initialLanguage);
  const [speechOutput, setSpeechOutput] = useState(true);
  const [speechOverrideUnsupported, setSpeechOverrideUnsupported] =
    useState(false);
  const [hdAvailable, setHdAvailable] = useState(false);
  const [captureMode, setCaptureMode] = useState<"hd" | "browser">("browser");
  const [herdOptions, setHerdOptions] = useState<AnimalSummaryOption[]>([]);
  const [listening, setListening] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [speechActive, setSpeechActive] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);
  const [interimTranscript, setInterimTranscript] = useState("");
  const [textInput, setTextInput] = useState("");
  const [micError, setMicError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [aiMode, setAiMode] = useState<"local-nlu" | "openai" | "gemini">(
    "local-nlu"
  );
  const [turns, setTurns] = useState<ConversationTurn[]>([]);
  const [waveTick, setWaveTick] = useState(0);

  const browserSpeechNative = useSyncExternalStore(
    () => () => {},
    () => {
      const win = window as unknown as {
        SpeechRecognition?: SpeechRecognitionCtor;
        webkitSpeechRecognition?: SpeechRecognitionCtor;
      };
      return Boolean(win.SpeechRecognition || win.webkitSpeechRecognition);
    },
    () => true
  );

  const mediaRecorderNative = useSyncExternalStore(
    () => () => {},
    () =>
      typeof navigator !== "undefined" &&
      Boolean(navigator.mediaDevices?.getUserMedia) &&
      typeof MediaRecorder !== "undefined",
    () => false
  );

  const speechSupported =
    (hdAvailable && mediaRecorderNative) ||
    (browserSpeechNative && !speechOverrideUnsupported);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const finalTranscriptRef = useRef("");
  const latestTranscriptRef = useRef("");
  const alternativesRef = useRef<string[]>([]);
  const silenceTimerRef = useRef<number | null>(null);
  const stopChimePlayedRef = useRef(false);
  const submitMessageRef = useRef<
    (text: string, alternatives?: string[]) => Promise<void>
  >(async () => {});
  const focusAnimalId = focusAnimal?.id;

  const triggerStopChimeOnce = useCallback(() => {
    if (!stopChimePlayedRef.current) {
      stopChimePlayedRef.current = true;
      if (speechOutput) {
        playVoiceChime("stop");
      }
    }
  }, [speechOutput]);

  // Detect live AI / HD transcription capabilities & herd roster
  // Always default to fast, zero-quota Live Browser Voice when supported by the browser,
  // and only offer HD Cloud Voice when OpenAI transcription is available.
  useEffect(() => {
    let active = true;
    fetch("/api/assistant", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          json: {
            aiMode?: "local-nlu" | "openai" | "gemini";
            hdTranscriptionAvailable?: boolean;
            animals?: AnimalSummaryOption[];
          } | null
        ) => {
          if (!active || !json) return;
          if (json.aiMode) setAiMode(json.aiMode);
          if (Array.isArray(json.animals)) setHerdOptions(json.animals);
          const canHd =
            Boolean(json.hdTranscriptionAvailable) &&
            typeof navigator !== "undefined" &&
            Boolean(navigator.mediaDevices?.getUserMedia) &&
            typeof MediaRecorder !== "undefined";
          setHdAvailable(canHd);
          // Default to instant Browser Speech whenever available so voice never blocks on cloud quota
          // Auto language detection needs the recorded-audio cloud path when available.
          setCaptureMode(canHd ? "hd" : "browser");
        }
      )
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Load persisted conversation turns from SQLite (scoped to focused animal when set)
  useEffect(() => {
    let active = true;
    const url = focusAnimalId
      ? `/api/assistant/history?animalId=${focusAnimalId}`
      : "/api/assistant/history";
    fetch(url, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { turns?: StoredAssistantTurn[] } | null) => {
        if (!active || !json?.turns) return;
        const mapped: ConversationTurn[] = json.turns.map((row) => ({
          id: `db-${row.id}`,
          dbTurnId: row.id,
          userText: row.userText,
          actionState:
            row.actionStatus === "confirmed" || row.actionStatus === "discarded"
              ? row.actionStatus
              : row.actionStatus === "pending" && row.pendingAction
                ? "pending"
                : undefined,
          response: {
            turnId: row.id,
            reply: row.reply,
            language: row.language,
            cleanedTranscript: row.cleanedTranscript,
            intent: row.intent,
            matchedAnimal: row.matchedAnimal,
            facts: row.facts,
            pendingAction: row.pendingAction,
            safetyNotice: row.safetyNotice,
            aiMode: row.aiMode,
          },
        }));
        setTurns(mapped);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [focusAnimalId]);

  useEffect(() => {
    if (!listening) return;
    const interval = window.setInterval(() => {
      setWaveTick((t) => (t + 1) % 360);
    }, 105);
    return () => window.clearInterval(interval);
  }, [listening]);

  const stopAudioMeter = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }
    setAudioLevel(0);
  }, []);

  useEffect(() => {
    return () => {
      if (silenceTimerRef.current !== null) {
        window.clearTimeout(silenceTimerRef.current);
      }
      recognitionRef.current?.abort();
      if (
        mediaRecorderRef.current &&
        mediaRecorderRef.current.state !== "inactive"
      ) {
        mediaRecorderRef.current.stop();
      }
      stopAudioMeter();
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [stopAudioMeter]);

  const speakReply = useCallback(
    async (text: string, lang: LanguageCode) => {
      if (!speechOutput || typeof window === "undefined") return;

      if ("speechSynthesis" in window) window.speechSynthesis.cancel();

      // Prefer natural Google/OpenAI speech when configured; retain browser TTS
      // as a zero-key fallback so the prototype remains fully runnable.
      try {
        const response = await fetch("/api/assistant/speak", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text, language: lang }),
        });
        if (response.ok && response.headers.get("content-type")?.includes("audio")) {
          const audioUrl = URL.createObjectURL(await response.blob());
          const audio = new Audio(audioUrl);
          audio.onended = () => URL.revokeObjectURL(audioUrl);
          audio.onerror = () => URL.revokeObjectURL(audioUrl);
          await audio.play();
          return;
        }
      } catch {
        // Browser speech is the resilient fallback if cloud TTS is unavailable.
      }

      if (!("speechSynthesis" in window)) return;
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = LANGUAGES[lang].speechLocale;
      utterance.rate = 0.96;
      window.speechSynthesis.speak(utterance);
    },
    [speechOutput]
  );

  const submitMessage = useCallback(
    async (rawText: string, alternatives?: string[]) => {
      const cleaned = rawText.trim();
      if (!cleaned || submitting) return;

      setSubmitting(true);
      setMicError(null);
      setTextInput("");
      setInterimTranscript("");

      try {
        const payload = JSON.stringify({
          message: cleaned,
          alternatives: alternatives?.length ? alternatives : undefined,
          language: language === "auto" ? "en" : language,
          focusAnimalId,
        });

        let res: Response;
        try {
          res = await fetch("/api/assistant", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: payload,
          });
        } catch {
          // One automatic retry handles transient dev-server HMR / brief network drops
          await new Promise((r) => setTimeout(r, 350));
          res = await fetch("/api/assistant", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: payload,
          });
        }

        const data = (await res.json()) as AssistantResponse & {
          error?: string;
        };
        if (!res.ok) {
          throw new Error(data.error || "Unable to reach PashuVaani.");
        }

        setAiMode(data.aiMode);
        const turn: ConversationTurn = {
          id: data.turnId
            ? `db-${data.turnId}`
            : `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          dbTurnId: data.turnId,
          userText: cleaned,
          response: data,
          actionState: data.pendingAction ? "pending" : undefined,
          editingAction: false,
        };
        setTurns((prev) => [turn, ...prev]);
        speakReply(data.reply, data.language);
      } catch (err) {
        const rawMsg =
          err instanceof Error ? err.message : "Could not process your request.";
        setMicError(
          /failed to fetch|fetch failed/i.test(rawMsg)
            ? language === "hi"
              ? "सर्वर से संपर्क टूट गया। कृपया फिर से बोलें या भेजें।"
              : "Temporary connection drop to the local server. Please tap send or speak again."
            : rawMsg
        );
      } finally {
        setSubmitting(false);
      }
    },
    [focusAnimalId, language, speakReply, submitting]
  );

  useEffect(() => {
    submitMessageRef.current = submitMessage;
  }, [submitMessage]);

  const startHdRecording = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setCaptureMode("browser");
      startBrowserSpeech();
      return;
    }

    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      mediaStreamRef.current = stream;

      // Live Web Audio amplitude analyser for organic waveform
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        audioCtxRef.current = ctx;
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        const dataArr = new Uint8Array(analyser.frequencyBinCount);

        const sample = () => {
          analyser.getByteTimeDomainData(dataArr);
          let sumSq = 0;
          for (let i = 0; i < dataArr.length; i += 1) {
            const v = (dataArr[i] - 128) / 128;
            sumSq += v * v;
          }
          const rms = Math.sqrt(sumSq / dataArr.length);
          const normalizedLevel = Math.min(1, rms * 5.2);
          setAudioLevel(normalizedLevel);
          setSpeechActive(normalizedLevel > 0.08);
          rafRef.current = requestAnimationFrame(sample);
        };
        rafRef.current = requestAnimationFrame(sample);
      }

      const mimeType = pickSupportedAudioMime();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        triggerStopChimeOnce();
        stopAudioMeter();
        setListening(false);
        setSpeechActive(false);

        const blob = new Blob(audioChunksRef.current, {
          type: mimeType || "audio/webm",
        });
        audioChunksRef.current = [];

        if (blob.size < 800) {
          setMicError(
            language === "hi"
              ? "रिकॉर्डिंग बहुत छोटी थी। कृपया माइक दबाकर पूरा वाक्य बोलें।"
              : "Recording was too short. Tap the microphone and speak your full sentence."
          );
          return;
        }

        setTranscribing(true);
        try {
          const ext = mimeType.includes("mp4")
            ? "m4a"
            : mimeType.includes("ogg")
              ? "ogg"
              : "webm";
          const form = new FormData();
          form.append("audio", blob, `farm-voice.${ext}`);
          form.append("language", language);
          if (focusAnimalId) {
            form.append("focusAnimalId", String(focusAnimalId));
          }

          const res = await fetch("/api/assistant/transcribe", {
            method: "POST",
            body: form,
          });
          const data = (await res.json()) as {
            text?: string;
            available?: boolean;
            error?: string;
          };

          if (!res.ok || !data.text) {
            if (data.available === false && browserSpeechNative) {
              setHdAvailable(false);
              setCaptureMode("browser");
            }
            throw new Error(
              data.error ||
                (language === "hi"
                  ? "आवाज़ समझ नहीं आई। कृपया फिर कोशिश करें या लिखें।"
                  : "Could not transcribe audio. Please try again or switch to Browser Speech.")
            );
          }

          setInterimTranscript(data.text);
          await submitMessageRef.current(data.text);
        } catch (err) {
          setMicError(
            err instanceof Error ? err.message : "Audio transcription failed."
          );
        } finally {
          setTranscribing(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      stopChimePlayedRef.current = false;
      setListening(true);
      setMicError(null);
      setInterimTranscript("");
    } catch {
      stopAudioMeter();
      setListening(false);
      setMicError(
        language === "hi"
          ? "माइक्रोफ़ोन की अनुमति नहीं मिली। कृपया ब्राउज़र में माइक अनुमति दें या नीचे लिखें।"
          : "Microphone access was denied. Allow microphone permission in your browser or type below."
      );
    }
  };

  const startBrowserSpeech = () => {
    // Web Speech has no reliable auto locale. Never silently force Hindi when
    // the user asks for auto-detection: that requires the OpenAI audio path.
    if (language === "auto") {
      setMicError(
        "Auto-detect needs OpenAI audio transcription. Configure OPENAI_API_KEY, or select English, Hindi or Gujarati to use browser speech."
      );
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const Ctor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Ctor) {
      setSpeechOverrideUnsupported(true);
      setMicError(
        language === "hi"
          ? "यह ब्राउज़र लाइव माइक्रोफ़ोन सपोर्ट नहीं करता। कृपया नीचे लिखकर पूछें।"
          : "Live browser speech recognition is unavailable here. Use the text input below."
      );
      return;
    }

    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }

    const recognition = new Ctor();
    const isAndroid =
      typeof navigator !== "undefined" && /android/i.test(navigator.userAgent);
    recognition.lang = LANGUAGES[language].speechLocale;
    recognition.interimResults = true;
    // Continuous mode on desktop prevents mid-sentence cutoff during pauses;
    // Android Chrome works more cleanly with single-shot to avoid duplicated segments.
    recognition.continuous = !isAndroid;
    recognition.maxAlternatives = 5;
    finalTranscriptRef.current = "";
    latestTranscriptRef.current = "";
    alternativesRef.current = [];

    const clearSilenceTimer = () => {
      if (silenceTimerRef.current !== null) {
        window.clearTimeout(silenceTimerRef.current);
        silenceTimerRef.current = null;
      }
    };

    const armSilenceAutoSubmit = () => {
      clearSilenceTimer();
      silenceTimerRef.current = window.setTimeout(() => {
        if (latestTranscriptRef.current.trim()) {
          try {
            recognition.stop();
          } catch {
            // ignore if already stopped
          }
        }
      }, 1900);
    };

    recognition.onstart = () => {
      stopChimePlayedRef.current = false;
      setListening(true);
      setSpeechActive(false);
      setInterimTranscript("");
    };

    recognition.onspeechstart = () => setSpeechActive(true);
    recognition.onspeechend = () => setSpeechActive(false);

    recognition.onresult = (event) => {
      let interim = "";
      let finalStr = "";
      const gatheredAlts = new Set<string>(alternativesRef.current);

      for (let i = 0; i < event.results.length; i += 1) {
        const resItem = event.results[i];
        const primary = resItem[0]?.transcript ?? "";
        if (resItem.isFinal) {
          finalStr = `${finalStr} ${primary}`.trim();
          for (let a = 0; a < resItem.length; a += 1) {
            const altText = resItem[a]?.transcript?.trim();
            if (altText) gatheredAlts.add(altText);
          }
        } else {
          interim = `${interim} ${primary}`.trim();
        }
      }

      if (finalStr) {
        finalTranscriptRef.current = finalStr;
        alternativesRef.current = Array.from(gatheredAlts);
      }

      const combined = [finalStr, interim].filter(Boolean).join(" ").trim();
      latestTranscriptRef.current = combined;
      setInterimTranscript(combined);

      if (combined) {
        armSilenceAutoSubmit();
      }
    };

    recognition.onerror = (event) => {
      clearSilenceTimer();
      setListening(false);
      setSpeechActive(false);
      if (
        event.error === "not-allowed" ||
        event.error === "service-not-allowed"
      ) {
        setMicError(
          language === "hi"
            ? "माइक्रोफ़ोन की अनुमति नहीं मिली। कृपया ब्राउज़र में माइक अनुमति दें या नीचे लिखें।"
            : "Microphone permission was denied. Allow microphone access in your browser or type below."
        );
      } else if (event.error === "no-speech") {
        setMicError(
          language === "hi"
            ? "कोई आवाज़ सुनाई नहीं दी। कृपया माइक दबाकर फिर से बोलें।"
            : "No speech detected. Tap the microphone and speak clearly."
        );
      } else if (event.error === "network") {
        setMicError(
          language === "hi"
            ? "ब्राउज़र स्पीच नेटवर्क बाधित हुआ। कृपया फिर कोशिश करें या नीचे लिखें।"
            : "Browser speech service had a brief network hiccup. Tap the microphone to retry or type below."
        );
      } else if (event.error !== "aborted") {
        setMicError(
          language === "hi"
            ? "आवाज़ सुनने में समस्या आई। कृपया फिर कोशिश करें या लिखकर भेजें।"
            : `Voice capture interrupted (${event.error}). Try again or type below.`
        );
      }
    };

    recognition.onend = () => {
      clearSilenceTimer();
      triggerStopChimeOnce();
      setListening(false);
      setSpeechActive(false);
      // Never drop captured words if Chrome ended before marking the final segment isFinal
      const captured = (
        finalTranscriptRef.current.trim() || latestTranscriptRef.current.trim()
      ).trim();
      const alts = [...alternativesRef.current];
      finalTranscriptRef.current = "";
      latestTranscriptRef.current = "";
      alternativesRef.current = [];
      if (captured) {
        void submitMessageRef.current(captured, alts);
      }
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      setListening(false);
      setMicError("Could not start microphone capture. Please try again.");
    }
  };

  const toggleListening = () => {
    if (typeof window === "undefined" || transcribing || submitting) return;
    setMicError(null);

    if (listening) {
      triggerStopChimeOnce();
      if (
        mediaRecorderRef.current &&
        mediaRecorderRef.current.state !== "inactive"
      ) {
        mediaRecorderRef.current.stop();
      }
      if (recognitionRef.current) {
        recognitionRef.current.stop();
      }
      return;
    }

    // Play start chime synchronously inside the tap gesture (so browsers never suspend it)
    // and let the 180ms chime clear before opening the mic so it isn't ducked or recorded.
    stopChimePlayedRef.current = false;
    if (speechOutput) {
      playVoiceChime("start");
    }

    const startCapture = () => {
      if (captureMode === "hd" && hdAvailable && mediaRecorderNative) {
        void startHdRecording();
      } else {
        startBrowserSpeech();
      }
    };

    if (speechOutput) {
      window.setTimeout(startCapture, 180);
    } else {
      startCapture();
    }
  };

  const updatePendingAction = (
    turnId: string,
    patch: Partial<PendingAssistantAction>
  ) => {
    setTurns((prev) =>
      prev.map((t) => {
        if (t.id !== turnId || !t.response.pendingAction) return t;
        const current = t.response.pendingAction;
        let nextAnimalPatch: Partial<PendingAssistantAction> = {};
        if (patch.animalId && patch.animalId !== current.animalId) {
          const found = herdOptions.find((a) => a.id === patch.animalId);
          if (found) {
            nextAnimalPatch = {
              animalId: found.id,
              animalName: found.name,
              animalTag: found.tagNumber,
              animalSpecies: found.species,
              animalBreed: found.breed,
            };
          }
        }
        return {
          ...t,
          response: {
            ...t.response,
            pendingAction: {
              ...current,
              ...patch,
              ...nextAnimalPatch,
            },
          },
        };
      })
    );
    const turn = turns.find((item) => item.id === turnId);
    const current = turn?.response.pendingAction;
    if (turn?.dbTurnId && current) {
      let animalPatch: Partial<PendingAssistantAction> = {};
      if (patch.animalId && patch.animalId !== current.animalId) {
        const found = herdOptions.find((a) => a.id === patch.animalId);
        if (found) {
          animalPatch = { animalId: found.id, animalName: found.name, animalTag: found.tagNumber, animalSpecies: found.species, animalBreed: found.breed };
        }
      }
      void fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          updatePendingTurnId: turn.dbTurnId,
          pendingAction: { ...current, ...patch, ...animalPatch },
          language,
        }),
      }).catch(() => {});
    }
  };

  const toggleEditAction = (turnId: string) => {
    setTurns((prev) =>
      prev.map((t) =>
        t.id === turnId ? { ...t, editingAction: !t.editingAction } : t
      )
    );
  };

  const handleConfirmAction = async (
    turnId: string,
    action: PendingAssistantAction,
    dbTurnId: number | undefined,
    responseLanguage: LanguageCode
  ) => {
    setConfirmingId(turnId);
    setMicError(null);
    try {
      const res = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          confirmAction: action,
          turnId: dbTurnId,
          language: responseLanguage,
          replaceExisting: Boolean(action.existingMilkRecord),
        }),
      });
      const result = (await res.json()) as AssistantResponse & {
        error?: string;
      };
      if (!res.ok) {
        throw new Error(result.error || "Could not save this record.");
      }

      setTurns((prev) =>
        prev.map((t) =>
          t.id === turnId
            ? {
                ...t,
                actionState: result.executed ? "confirmed" : "pending",
                editingAction: false,
                response: {
                  ...result,
                  pendingAction: result.executed ? null : result.pendingAction ?? action,
                },
              }
            : t
        )
      );
      speakReply(result.reply, result.language);
      if (result.executed) {
        onDataMutated?.();
      }
    } catch (err) {
      setMicError(
        err instanceof Error ? err.message : "Failed to confirm action."
      );
    } finally {
      setConfirmingId(null);
    }
  };

  const handleDiscardAction = (turnId: string, dbTurnId?: number) => {
    setTurns((prev) =>
      prev.map((t) =>
        t.id === turnId
          ? {
              ...t,
              actionState: "discarded",
              editingAction: false,
              response: { ...t.response, pendingAction: null },
            }
          : t
      )
    );
    if (dbTurnId) {
      void fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ discardTurnId: dbTurnId, language }),
      }).catch(() => {});
    }
  };

  const handleClearHistory = async () => {
    const url = focusAnimalId
      ? `/api/assistant/history?animalId=${focusAnimalId}`
      : "/api/assistant/history";
    await fetch(url, { method: "DELETE" });
    setTurns([]);
  };

  const replaySpeech = (text: string, lang: LanguageCode) => {
    void speakReply(text, lang);
  };

  const latestTurn = turns[0] ?? null;
  const activeAnimal = latestTurn?.response.matchedAnimal ?? focusAnimal ?? null;
  const promptAnimalName = focusAnimal?.name ?? herdOptions[0]?.name ?? "Gauri";
  const samplePrompts = getSamplePrompts(
    language === "auto" ? "en" : language,
    promptAnimalName
  );
  const isImmersive = variant === "immersive";

  return (
    <div className="space-y-8">
      {/* Voice Stage */}
      <section
        className={`relative overflow-hidden rounded-2xl border transition-colors duration-150 ${
          isImmersive
            ? "bg-[var(--stage-bg)] border-[var(--stage-border)] text-[var(--stage-ink)]"
            : "bg-[var(--surface)] border-[var(--border-hairline)] text-[var(--ink-primary)]"
        }`}
      >
        {/* Top Utility Strip */}
        <div
          className={`flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b ${
            isImmersive
              ? "border-[var(--stage-border)]"
              : "border-[var(--border-hairline)]"
          }`}
        >
          <div className="flex items-center gap-2 text-xs">
            <span
              aria-hidden="true"
              className={`inline-block h-2 w-2 rounded-full ${
                listening || transcribing
                  ? "bg-[#4CC38A]"
                  : isImmersive
                    ? "bg-[var(--stage-muted)]"
                    : "bg-[var(--positive)]"
              }`}
            />
            <span
              className={
                isImmersive
                  ? "text-[var(--stage-secondary)]"
                  : "text-[var(--ink-secondary)]"
              }
            >
              {focusAnimal
                ? `Focused on ${focusAnimal.name} (${focusAnimal.tagNumber})`
                : aiMode === "local-nlu"
                  ? "Local farm companion · No AI key needed"
                  : `Farm assistant · ${aiMode === "openai" ? "OpenAI" : "Gemini"}`}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Available voice languages */}
            <label
              className={`inline-flex h-8 items-center gap-2 rounded-lg px-2.5 border text-xs font-medium transition-colors duration-150 ${
                isImmersive
                  ? "border-[var(--stage-border)] bg-[var(--stage-raised)] text-[var(--stage-ink)]"
                  : "border-[var(--border-control)] bg-[var(--bg-page)] text-[var(--ink-primary)]"
              }`}
            >
              <Globe
                className="h-4 w-4 shrink-0 opacity-75"
                strokeWidth={1.5}
                aria-hidden="true"
              />
              <select
                aria-label="Voice assistant language"
                value={language}
                onChange={(e) => {
                  const next = e.target.value as LanguageCode | "auto";
                  setLanguageOverride(next);
                  if (next !== "auto" && (next === "en" || next === "hi" || next === "gu")) {
                    setAppLanguage(next);
                  }
                }}
                className={`bg-transparent text-xs font-medium focus:outline-none cursor-pointer pr-1 ${
                  isImmersive
                    ? "text-[var(--stage-ink)]"
                    : "text-[var(--ink-primary)]"
                }`}
              >
                <option value="auto" className="bg-[var(--surface)] text-[var(--ink-primary)]">
                  Auto-detect (Hindi / Gujarati / English)
                </option>
                {LANGUAGE_LIST.map((lang) => (
                  <option
                    key={lang.code}
                    value={lang.code}
                    className="bg-[var(--surface)] text-[var(--ink-primary)]"
                  >
                    {lang.nativeLabel} ({lang.label})
                  </option>
                ))}
              </select>
            </label>

            {/* Spoken Voice Toggle */}
            <button
              type="button"
              onClick={() => {
                setSpeechOutput((v) => !v);
                if (
                  typeof window !== "undefined" &&
                  "speechSynthesis" in window
                ) {
                  window.speechSynthesis.cancel();
                }
              }}
              aria-pressed={speechOutput}
              aria-label={
                speechOutput ? "Mute spoken replies" : "Enable spoken replies"
              }
              className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-colors duration-150 ${
                isImmersive
                  ? "border-[var(--stage-border)] text-[var(--stage-secondary)] hover:bg-[var(--stage-raised)] hover:text-[var(--stage-ink)]"
                  : "border-[var(--border-control)] text-[var(--ink-secondary)] hover:bg-[var(--surface-raised)] hover:text-[var(--ink-primary)]"
              }`}
            >
              {speechOutput ? (
                <Volume2 className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              ) : (
                <VolumeX className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Center Voice Canvas */}
        <div className="px-6 py-10 sm:px-8 sm:py-12 flex flex-col items-center text-center">
          {/* Prompt Headline */}
          <div className="max-w-2xl min-h-[72px] flex flex-col items-center justify-center">
            {listening ? (
              <>
                <p
                  className={`text-xs font-medium ${
                    isImmersive
                      ? "text-[var(--stage-secondary)]"
                      : "text-[var(--positive)]"
                  }`}
                >
                  {captureMode === "hd" && hdAvailable
                    ? language === "gu"
                      ? "HD ઑડિયો રેકોર્ડ થઈ રહ્યો છે · પૂરું થાય ત્યારે માઇક દબાવો"
                      : language === "hi"
                        ? "HD ऑडियो रिकॉर्ड हो रहा है · समाप्त होने पर दबाएं"
                        : "Recording HD audio · Tap mic when finished"
                    : language === "gu"
                      ? speechActive ? "સાંભળી રહ્યા છીએ" : "બોલો, પશુવાણી સાંભળી રહી છે"
                      : language === "hi"
                        ? speechActive
                          ? "सुन रहे हैं"
                          : "बोलिए, पशुवाणी सुन रही है"
                        : speechActive
                          ? "Capturing speech"
                          : "Listening — speak naturally"}
                </p>
                <p
                  className={`mt-2 font-serif text-2xl sm:text-4xl leading-snug ${
                    isImmersive
                      ? "text-[var(--stage-ink)]"
                      : "text-[var(--ink-primary)]"
                  }`}
                >
                  {interimTranscript
                    ? `“${interimTranscript}”`
                    : language === "gu"
                      ? `“${promptAnimalName} એ આજે 8 લિટર દૂધ આપ્યું”`
                      : language === "hi"
                        ? `“${promptAnimalName} ने आज 8 लीटर दूध दिया”`
                        : `“Today ${promptAnimalName} is not eating properly”`}
                </p>
              </>
            ) : transcribing ? (
              <p
                className={`font-serif text-2xl sm:text-3xl ${
                  isImmersive
                    ? "text-[var(--stage-ink)]"
                    : "text-[var(--ink-primary)]"
                }`}
              >
                {language === "gu" ? "તમારો અવાજ સમજી રહ્યા છીએ" : language === "hi" ? "आपकी आवाज़ समझ रहे हैं" : "Transcribing speech"}
              </p>
            ) : submitting ? (
              <p
                className={`font-serif text-2xl sm:text-3xl ${
                  isImmersive
                    ? "text-[var(--stage-ink)]"
                    : "text-[var(--ink-primary)]"
                }`}
              >
                {language === "gu" ? "ફાર્મના રેકોર્ડ તપાસી રહ્યા છીએ" : language === "hi" ? "फार्म रिकॉर्ड देख रहे हैं" : "Checking farm records"}
              </p>
            ) : (
              <>
                <p
                  className={`font-mono text-xs ${
                    isImmersive
                      ? "text-[var(--stage-muted)]"
                      : "text-[var(--ink-muted)]"
                  }`}
                >
                  {language === "auto"
                    ? "Auto-detect · Hindi / Gujarati / English"
                    : `${LANGUAGES[language].nativeLabel} · ${LANGUAGES[language].speechLocale}`}
                </p>
                <h2
                  className={`mt-2 font-serif text-3xl sm:text-[2.5rem] leading-[1.08] tracking-[-0.02em] ${
                    isImmersive
                      ? "text-[var(--stage-ink)]"
                      : "text-[var(--ink-primary)]"
                  }`}
                >
                  {focusAnimal
                    ? language === "gu"
                      ? `${focusAnimal.name} વિશે આજે શું જણાવશો?`
                      : language === "hi"
                        ? `${focusAnimal.name} के बारे में क्या बताना है?`
                        : `How is ${focusAnimal.name} doing today?`
                    : language === "gu"
                      ? "આજે તમારા પશુઓ વિશે શું નોંધવું છે?"
                      : language === "hi"
                        ? "आज अपने पशुओं के बारे में क्या दर्ज करें?"
                        : "Tell PashuVaani about your herd"}
                </h2>
              </>
            )}
          </div>

          {/* Microphone Control + GPU-Composited Acoustic Waveform */}
          <div className="mt-8 flex flex-col items-center">
            <div className="relative flex items-center justify-center">
              {listening && (
                <>
                  <span
                    aria-hidden="true"
                    className={`voice-ripple-1 absolute h-28 w-28 rounded-full border ${
                      isImmersive
                        ? "border-[#4CC38A]/50"
                        : "border-[var(--positive)]/40"
                    }`}
                  />
                  <span
                    aria-hidden="true"
                    className={`voice-ripple-2 absolute h-28 w-28 rounded-full border ${
                      isImmersive
                        ? "border-[var(--stage-ink)]/30"
                        : "border-[var(--accent)]/25"
                    }`}
                  />
                </>
              )}

              <button
                type="button"
                onClick={toggleListening}
                disabled={submitting || transcribing}
                aria-label={
                  listening ? "Stop listening" : "Start voice recording"
                }
                aria-pressed={listening}
                className={`relative z-10 flex h-24 w-24 items-center justify-center rounded-full transition-[background-color,transform,opacity] duration-150 active:scale-[0.98] disabled:opacity-50 ${
                  listening
                    ? "bg-[var(--positive)] text-[var(--accent-ink)] ring-4 ring-[#4CC38A]/30"
                    : isImmersive
                      ? "bg-[var(--stage-ink)] text-[var(--stage-bg)] hover:bg-[#FFFFFF]"
                      : "bg-[var(--accent)] text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
                }`}
              >
                {listening ? (
                  <MicOff className="h-7 w-7" strokeWidth={1.5} aria-hidden="true" />
                ) : (
                  <Mic className="h-7 w-7" strokeWidth={1.5} aria-hidden="true" />
                )}
              </button>
            </div>

            {/* Waveform Bars — transform scaleY only (never animates height) */}
            <div
              aria-hidden="true"
              className="mt-6 flex h-8 items-center justify-center gap-1.5"
            >
              {WAVE_BARS.map((base, idx) => {
                const liveBoost =
                  captureMode === "hd" && audioLevel > 0
                    ? Math.max(0.22, audioLevel)
                    : speechActive
                      ? 0.9
                      : 0.45;
                const energy = listening
                  ? 0.25 +
                    liveBoost *
                      0.75 *
                      Math.abs(Math.sin(waveTick * 0.42 + idx * 0.68))
                  : 0.16;
                const scaleY = Math.max(0.16, Math.min(1, base * energy));
                return (
                  <span
                    key={idx}
                    style={{ transform: `scaleY(${scaleY})` }}
                    className={`h-8 w-[3px] rounded-full transition-transform duration-100 ${
                      listening
                        ? isImmersive
                          ? "bg-[#4CC38A]"
                          : "bg-[var(--positive)]"
                        : isImmersive
                          ? "bg-[var(--stage-ink)]/20"
                          : "bg-[var(--border-control)]"
                    }`}
                  />
                );
              })}
            </div>

            <p
              className={`mt-2 text-xs ${
                isImmersive
                  ? "text-[var(--stage-muted)]"
                  : "text-[var(--ink-muted)]"
              }`}
            >
              {listening
                ? language === "gu"
                  ? "બોલવાનું પૂરું થાય ત્યારે ફરી માઇક દબાવો"
                  : language === "hi"
                    ? "बोलकर समाप्त करने के लिए फिर से माइक दबाएं"
                    : "Tap microphone again when finished"
                : speechSupported
                  ? language === "gu"
                    ? "માઇક્રોફોન દબાવો અને બોલો"
                    : language === "hi"
                      ? "माइक्रोफ़ोन दबाएं और बोलें"
                      : "Tap microphone to speak"
                  : language === "gu"
                    ? "આ બ્રાઉઝરમાં નીચે લખો"
                    : language === "hi"
                      ? "इस ब्राउज़र में नीचे टाइप करें"
                      : "Type below on this browser"}
            </p>
          </div>

          {micError && (
            <p
              role="alert"
              className={`mt-5 max-w-lg rounded-lg px-4 py-2.5 text-xs ${
                isImmersive
                  ? "bg-[var(--negative)]/30 text-[var(--stage-ink)] border border-[var(--stage-border)]"
                  : "bg-[var(--negative-soft)] text-[var(--negative)] border border-[var(--negative)]/20"
              }`}
            >
              {micError}
            </p>
          )}

          {/* Text Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submitMessage(textInput);
            }}
            className="mt-6 w-full max-w-2xl"
          >
            <div
              className={`flex items-center gap-2 rounded-xl border p-1.5 pl-4 transition-colors duration-150 ${
                isImmersive
                  ? "border-[var(--stage-border)] bg-[var(--stage-raised)] focus-within:border-[var(--stage-secondary)]"
                  : "border-[var(--border-control)] bg-[var(--bg-page)] focus-within:border-[var(--accent)]"
              }`}
            >
              <input
                type="text"
                value={textInput}
                onChange={(e) => setTextInput(e.target.value)}
                placeholder={
                  language === "hi"
                    ? `यहाँ लिखें, जैसे: आज ${promptAnimalName} चारा नहीं खा रही`
                    : `Type a note or question about ${promptAnimalName}`
                }
                aria-label="Message PashuVaani"
                className={`w-full bg-transparent text-sm focus:outline-none ${
                  isImmersive
                    ? "text-[var(--stage-ink)] placeholder:text-[var(--stage-muted)]"
                    : "text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
                }`}
              />
              <button
                type="submit"
                disabled={submitting || transcribing || !textInput.trim()}
                aria-label="Send message"
                className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors duration-150 disabled:opacity-40 ${
                  isImmersive
                    ? "bg-[var(--stage-ink)] text-[var(--stage-bg)] hover:bg-[#FFFFFF]"
                    : "bg-[var(--accent)] text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
                }`}
              >
                <Send className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              </button>
            </div>
          </form>

          {/* Suggested Phrases */}
          <div className="mt-4 flex flex-wrap justify-center gap-2 max-w-3xl">
            {samplePrompts.slice(0, 4).map((prompt) => {
              const cleanPrompt = prompt.replace(/\.$/, "");
              return (
                <button
                  key={prompt}
                  type="button"
                  disabled={submitting || transcribing}
                  onClick={() => void submitMessage(prompt)}
                  className={`rounded-lg px-3 py-1.5 text-xs transition-colors duration-150 ${
                    isImmersive
                      ? "border border-[var(--stage-border)] bg-[var(--stage-raised)] text-[var(--stage-secondary)] hover:text-[var(--stage-ink)]"
                      : "border border-[var(--border-hairline)] bg-[var(--bg-page)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  {cleanPrompt}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Conversation History */}
      {turns.length > 0 && (
        <section className="space-y-6">
          <div className="flex items-center justify-between gap-4 border-b border-[var(--border-hairline)] pb-3">
            <p className="meta-label">
              {focusAnimal
                ? `${focusAnimal.name}'s voice history`
                : "Recent voice conversation"}{" "}
              <span className="font-mono tabular-nums">({turns.length})</span>
            </p>
            <button
              type="button"
              onClick={() => void handleClearHistory()}
              className="inline-flex items-center gap-1.5 text-xs text-[var(--ink-muted)] transition-colors duration-150 hover:text-[var(--negative)]"
            >
              <Trash2 className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              <span>Clear history</span>
            </button>
          </div>

          {turns.map((turn, index) => {
            const animal = turn.response.matchedAnimal ?? activeAnimal;
            const pending = turn.response.pendingAction;

            return (
              <article
                key={turn.id}
                className={`pv-card p-6 ${
                  index === 0 ? "border-[var(--border-control)]" : ""
                }`}
              >
                <div className="grid gap-6 lg:grid-cols-12">
                  {/* Left: Identified Animal */}
                  {animal && (
                    <div className="lg:col-span-4 flex lg:flex-col gap-4 items-center lg:items-start lg:border-r lg:border-[var(--border-hairline)] lg:pr-6">
                      <img
                        src={getAnimalPhotoUrl(animal.photoUrl, animal.species)}
                        alt={animal.name}
                        className="h-20 w-24 lg:h-40 lg:w-full rounded-xl object-cover shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="meta-label">Identified animal</p>
                        <div className="mt-1 flex items-center gap-2">
                          <Link
                            href={`/animals/${animal.id}`}
                            className="inline-flex items-center gap-1.5 text-xl font-medium text-[var(--ink-primary)] hover:underline"
                          >
                            <span>{animal.name}</span>
                            <ArrowRight
                              className="h-4 w-4 text-[var(--ink-muted)]"
                              strokeWidth={1.5}
                              aria-hidden="true"
                            />
                          </Link>
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-[var(--ink-muted)]">
                          <span className="tag-stamp">{animal.tagNumber}</span>
                          <span>
                            {animal.breed || animal.species} · {animal.gender}
                          </span>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Right: Speech, Reply & Confirmation */}
                  <div
                    className={
                      animal
                        ? "lg:col-span-8 space-y-5"
                        : "lg:col-span-12 space-y-5"
                    }
                  >
                    <div>
                      <p className="meta-label">Recognized speech</p>
                      <p className="mt-1 text-xl font-medium leading-snug text-[var(--ink-primary)]">
                        “{turn.userText}”
                      </p>
                      {turn.response.cleanedTranscript && (
                        <p className="mt-1 text-xs text-[var(--positive)]">
                          Understood as: “{turn.response.cleanedTranscript}”
                        </p>
                      )}
                    </div>

                    <div className="border-t border-[var(--border-hairline)] pt-4">
                      <div className="flex items-center justify-between gap-2">
                        <p className="meta-label text-[var(--accent)]">
                          PashuVaani
                        </p>
                        <button
                          type="button"
                          onClick={() =>
                            replaySpeech(turn.response.reply, turn.response.language)
                          }
                          className="pv-btn-secondary h-8 px-2.5 text-xs"
                        >
                          <Volume2
                            className="h-4 w-4 text-[var(--ink-muted)]"
                            strokeWidth={1.5}
                            aria-hidden="true"
                          />
                          <span>Listen</span>
                        </button>
                      </div>
                      <p className="mt-2 text-sm leading-relaxed text-[var(--ink-primary)]">
                        {turn.response.reply}
                      </p>
                    </div>

                    {/* Veterinary Safety Notice */}
                    {turn.response.safetyNotice && (
                      <div className="flex items-start gap-3 rounded-lg border border-[var(--negative)]/20 bg-[var(--negative-soft)] px-4 py-3 text-sm text-[var(--ink-primary)]">
                        <ShieldAlert
                          className="h-4 w-4 text-[var(--negative)] shrink-0 mt-0.5"
                          strokeWidth={1.5}
                          aria-hidden="true"
                        />
                        <p className="leading-relaxed">
                          {turn.response.safetyNotice}
                        </p>
                      </div>
                    )}

                    {/* Action Confirmation Surface */}
                    {pending && turn.actionState === "pending" && (
                      <div className="rounded-xl border border-[var(--border-control)] bg-[var(--bg-page)] p-5 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-medium text-[var(--ink-primary)]">
                            Confirm before saving
                          </span>
                          <div className="flex items-center gap-3">
                            <span className="font-mono text-xs text-[var(--ink-muted)] tabular-nums">
                              {formatLongDate(pending.date)}
                            </span>
                            <button
                              type="button"
                              onClick={() => toggleEditAction(turn.id)}
                              className="pv-btn-secondary h-8 px-2.5 text-xs"
                            >
                              <Pencil
                                className="h-4 w-4 text-[var(--ink-muted)]"
                                strokeWidth={1.5}
                                aria-hidden="true"
                              />
                              <span>
                                {turn.editingAction ? "Done editing" : "Edit"}
                              </span>
                            </button>
                          </div>
                        </div>

                        {turn.editingAction ? (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                            {herdOptions.length > 0 && (
                              <div>
                                <label
                                  htmlFor={`turn-${turn.id}-animal`}
                                  className="block text-xs font-medium text-[var(--ink-secondary)] mb-1"
                                >
                                  Animal
                                </label>
                                <select
                                  id={`turn-${turn.id}-animal`}
                                  value={pending.animalId}
                                  onChange={(e) =>
                                    updatePendingAction(turn.id, {
                                      animalId: Number(e.target.value),
                                    })
                                  }
                                  className="pv-input min-h-0 h-9 py-1 text-xs"
                                >
                                  {herdOptions.map((a) => (
                                    <option key={a.id} value={a.id}>
                                      {a.name} ({a.tagNumber})
                                    </option>
                                  ))}
                                </select>
                              </div>
                            )}

                            <div>
                              <label
                                htmlFor={`turn-${turn.id}-date`}
                                className="block text-xs font-medium text-[var(--ink-secondary)] mb-1"
                              >
                                Date
                              </label>
                              <input
                                id={`turn-${turn.id}-date`}
                                type="date"
                                value={pending.date}
                                onChange={(e) =>
                                  updatePendingAction(turn.id, {
                                    date: e.target.value,
                                  })
                                }
                                className="pv-input min-h-0 h-9 py-1 text-xs tabular-nums"
                              />
                            </div>

                            {pending.type === "log_milk" ? (
                              <div>
                                <label
                                  htmlFor={`turn-${turn.id}-litres`}
                                  className="block text-xs font-medium text-[var(--ink-secondary)] mb-1"
                                >
                                  Milk quantity (litres)
                                </label>
                                <input
                                  id={`turn-${turn.id}-litres`}
                                  type="number"
                                  inputMode="decimal"
                                  step="0.1"
                                  min="0.1"
                                  max="120"
                                  value={pending.quantityLitres ?? ""}
                                  onChange={(e) =>
                                    updatePendingAction(turn.id, {
                                      quantityLitres: Number(e.target.value),
                                    })
                                  }
                                  className="pv-input min-h-0 h-9 py-1 text-xs tabular-nums"
                                />
                              </div>
                            ) : (
                              <>
                                <div>
                                  <label
                                    htmlFor={`turn-${turn.id}-category`}
                                    className="block text-xs font-medium text-[var(--ink-secondary)] mb-1"
                                  >
                                    Category
                                  </label>
                                  <select
                                    id={`turn-${turn.id}-category`}
                                    value={pending.category ?? ""}
                                    onChange={(e) =>
                                      updatePendingAction(turn.id, {
                                        category: e.target.value as
                                          | HealthCategory
                                          | ReminderCategory,
                                      })
                                    }
                                    className="pv-input min-h-0 h-9 py-1 text-xs"
                                  >
                                    {(pending.type === "log_health"
                                      ? HEALTH_CATEGORIES
                                      : REMINDER_CATEGORIES
                                    ).map((c) => (
                                      <option key={c} value={c}>
                                        {c}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                                <div className="sm:col-span-2">
                                  <label
                                    htmlFor={`turn-${turn.id}-detail`}
                                    className="block text-xs font-medium text-[var(--ink-secondary)] mb-1"
                                  >
                                    {pending.type === "log_health"
                                      ? "Health observation"
                                      : "Reminder title"}
                                  </label>
                                  <input
                                    id={`turn-${turn.id}-detail`}
                                    type="text"
                                    value={
                                      pending.type === "log_health"
                                        ? pending.description ??
                                          pending.title ??
                                          ""
                                        : pending.title ?? ""
                                    }
                                    onChange={(e) =>
                                      updatePendingAction(
                                        turn.id,
                                        pending.type === "log_health"
                                          ? {
                                              description: e.target.value,
                                              title: e.target.value.slice(0, 72),
                                            }
                                          : { title: e.target.value }
                                      )
                                    }
                                    className="pv-input min-h-0 h-9 py-1 text-xs"
                                  />
                                </div>
                              </>
                            )}
                          </div>
                        ) : (
                          <dl className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
                            <div>
                              <dt className="text-xs text-[var(--ink-muted)]">
                                Animal
                              </dt>
                              <dd className="mt-0.5 font-medium text-[var(--ink-primary)]">
                                {pending.animalName}{" "}
                                <span className="font-mono text-xs text-[var(--ink-muted)]">
                                  ({pending.animalTag})
                                </span>
                              </dd>
                            </div>
                            <div>
                              <dt className="text-xs text-[var(--ink-muted)]">
                                Record type
                              </dt>
                              <dd className="mt-0.5 font-medium text-[var(--ink-primary)] tabular-nums">
                                {pending.type === "log_milk"
                                  ? `Milk · ${formatLitres(pending.quantityLitres)} L`
                                  : pending.type === "create_reminder"
                                    ? `Care task · ${pending.category}`
                                    : `Health · ${pending.category}`}
                              </dd>
                            </div>
                            <div>
                              <dt className="text-xs text-[var(--ink-muted)]">
                                Details
                              </dt>
                              <dd className="mt-0.5 font-medium text-[var(--ink-primary)]">
                                {pending.type === "log_milk"
                                  ? pending.existingMilkRecord
                                    ? `Updates ${formatLitres(pending.existingMilkRecord.quantityLitres)} L to ${formatLitres(pending.quantityLitres)} L`
                                    : "New daily yield"
                                  : pending.type === "log_health"
                                    ? pending.description ||
                                      pending.title ||
                                      pending.summary
                                    : pending.title || pending.summary}
                              </dd>
                            </div>
                          </dl>
                        )}

                        <div className="flex flex-wrap items-center gap-3 pt-1">
                          <button
                            type="button"
                            disabled={confirmingId === turn.id}
                            onClick={() =>
                              void handleConfirmAction(
                                turn.id,
                                pending,
                                turn.dbTurnId,
                                turn.response.language
                              )
                            }
                            className="pv-btn-primary"
                          >
                            <Check className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                            <span>
                              {confirmingId === turn.id
                                ? "Saving"
                                : pending.existingMilkRecord
                                  ? "Confirm & update total"
                                  : "Confirm & save"}
                            </span>
                          </button>
                          <button
                            type="button"
                            disabled={confirmingId === turn.id}
                            onClick={() =>
                              handleDiscardAction(turn.id, turn.dbTurnId)
                            }
                            className="pv-btn-secondary"
                          >
                            <X className="h-4 w-4 text-[var(--ink-muted)]" strokeWidth={1.5} aria-hidden="true" />
                            <span>Discard</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {turn.actionState === "confirmed" && (
                      <div className="inline-flex items-center gap-2 rounded-lg bg-[var(--positive-soft)] px-3 py-1.5 text-xs font-medium text-[var(--positive)]">
                        <Check className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                        <span>Saved to farm records</span>
                      </div>
                    )}

                    {turn.actionState === "discarded" && (
                      <p className="text-xs text-[var(--ink-muted)]">
                        Draft discarded — no record saved
                      </p>
                    )}

                    {/* Referenced Records */}
                    {turn.response.facts.length > 0 && (
                      <div className="border-t border-[var(--border-hairline)] pt-4">
                        <p className="meta-label">Records referenced</p>
                        <div className="mt-2 flex flex-wrap gap-2">
                          {turn.response.facts.map((fact, fIdx) => (
                            <div
                              key={`${fact.label}-${fIdx}`}
                              className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-page)] px-3 py-1.5 text-xs"
                            >
                              <span className="font-medium text-[var(--ink-primary)]">
                                {fact.label}:
                              </span>{" "}
                              <span className="text-[var(--ink-secondary)]">
                                {fact.value}
                              </span>
                              {fact.date && (
                                <span className="ml-1.5 font-mono text-[var(--ink-muted)] tabular-nums">
                                  ({fact.date})
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </section>
      )}
    </div>
  );
}
