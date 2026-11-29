# PashuVaani — Voice-First AI Livestock Companion

**Core identity:** Intelligence. **Primary experience:** Voice.

PashuVaani is a voice-first livestock management and animal-care companion built with Next.js App Router, TypeScript, Tailwind CSS, Recharts, and Node.js's built-in SQLite engine. Farmers can speak naturally (or type when voice recognition is unavailable) to log health observations, record daily milk yields, schedule reminders, and ask historical questions backed by real database records.

---

## Prototype Scope

PashuVaani is intentionally focused on one end-to-end task: **recording and recalling daily dairy milk entries by voice**.

1. **Speak first:** farmers say a natural phrase such as "Gauri ne aaj 8 litre doodh diya".
2. **Local understanding:** local NLU identifies the animal, quantity and date without requiring an AI API key.
3. **Confirm before saving:** the farmer reviews the extracted milk entry before it is written to SQLite.
4. **Recall from memory:** ask how much milk an animal gave yesterday or last week; answers are grounded in saved records.
5. **Simple supporting screens:** basic animal profiles and a read-only milk record history.

The voice assistant supports **automatic Hindi, Gujarati, and Indian English detection**, plus a manual language override. Native Hindi/Gujarati scripts and common romanized Hindi/Gujarati phrases are detected after transcription. Replies use the detected language for both on-screen text and speech.

When cloud credentials are configured, the voice pipeline prefers Google Cloud Speech-to-Text for Indian-language recognition, then Gemini audio, then OpenAI transcription. Speech output prefers Google's native Hindi/Gujarati voices, then OpenAI TTS. Browser speech recognition and browser speech synthesis remain the no-key fallback. For reliable automatic language detection, configure at least one cloud transcription provider.

When OpenAI or Gemini credentials are supplied, structured intent repair and grounded reply enhancement are enabled automatically. Set `PASHUVAANI_ENABLE_GPT_ASSIST=false` to disable LLM calls and use local NLU only. The core demo still works without credentials.

Health notes and reminders remain in the underlying data/API layer for future expansion and safety continuity, but they are not part of the main prototype navigation or demo flow.

---

## Safety & Trust Boundaries

- Never fabricates historical events, milk figures, or diagnoses.
- Never prescribes medications or dosages.
- Distinguishes verified database facts from general care suggestions.
- Advises contacting a qualified veterinarian when serious symptoms are logged or detected.
- Requires explicit user confirmation before executing assistant-triggered database writes.

---

## Tech Stack

- **Framework:** Next.js 16 (App Router, Node.js runtime for API routes)
- **Language:** TypeScript (`strict: true`)
- **UI & Charts:** React 19, Tailwind CSS v4, Lucide React, Recharts
- **Database:** Node.js built-in `node:sqlite` with WAL mode, foreign keys, and parameterized queries

---

## Local Setup (No API Keys Required)

### Prerequisites
- Node.js 22.13+ (required for the built-in `node:sqlite` API used by this project)
- npm

### Run Locally

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

The SQLite database is automatically initialized at `data/pashuvaani.db` on first request, preserving any existing data and seeding **Gauri (`COW-001`)** on an empty initial setup.

### Production Build

```bash
npm run typecheck
npm run lint
npm run build
npm start
```

---

## Optional AI Provider Configuration

Copy `.env.example` to `.env.local` only if you explicitly want to experiment with optional GPT/Gemini assistance:

```bash
cp .env.example .env.local
```

Supported environment variables:
- `PASHUVAANI_DB_PATH` — Optional SQLite path override (defaults to `./data/pashuvaani.db`)
- `GOOGLE_CLOUD_SPEECH_API_KEY` — Google Cloud Speech-to-Text (also used as the TTS credential if the TTS key is omitted and the key has that API enabled)
- `GOOGLE_CLOUD_TTS_API_KEY` — Optional separate Google Cloud Text-to-Speech key
- `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `OPENAI_TRANSCRIBE_MODEL` — OpenAI transcription fallback
- `OPENAI_TTS_MODEL`, `OPENAI_TTS_VOICE` — OpenAI speech output fallback
- `PASHUVAANI_ENABLE_GPT_ASSIST=false` — Disable LLM intent repair and reply enhancement (enabled automatically when an OpenAI/Gemini key is configured)
- `OPENAI_MODEL` — OpenAI chat model used for optional LLM assistance
- `GEMINI_API_KEY`, `GEMINI_MODEL` — Gemini audio transcription and optional LLM assistance

The core record workflow remains available without paid AI services. Cloud speech providers are used automatically when their keys are configured; otherwise the browser fallback is used. LLM-based intent repair/reply enhancement activates when OpenAI/Gemini credentials are present; set `PASHUVAANI_ENABLE_GPT_ASSIST=false` to avoid those API calls. Browser speech recognition may use network services and does not guarantee offline transcription.

---

## Docker Setup (Persistent SQLite Volume)

```bash
docker compose up --build
```

SQLite data is persisted in the named Docker volume `pashuvaani_data` mounted at `/app/data`. Uploaded animal photos are persisted separately in `pashuvaani_uploads` mounted at `/app/public/uploads`. Docker manages both volumes across container restarts.

---

## Live Demonstration Script

1. Open the dashboard and select **Speak**.
2. Say: `"Gauri ne aaj 8 litre doodh diya."`
3. Review the detected animal, quantity and date, then confirm the save.
4. Ask: `"Gauri ne pichhle hafte kitna doodh diya?"`
5. Verify the assistant reads actual dated records from SQLite, or clearly says no records were found.
6. Open **Animals** or **Records** only to inspect saved information; do not use a manual form for the core demo.

## API Reference

- `GET /api/health` — Database & AI status check
- `GET /api/dashboard` — Live farm KPIs, alerts, and 14-day milk trend
- `GET /api/animals`, `POST /api/animals` — List/search/filter or register animals
- `GET /api/animals/[id]` — Full animal profile, health, milk, reminders, and timeline
- `GET /api/animals/[id]/health`, `POST /api/animals/[id]/health` — Animal health history
- `GET /api/health-records`, `POST /api/health-records` — Farm-wide health records
- `GET /api/animals/[id]/milk`, `POST /api/animals/[id]/milk` — Animal milk history & conflict-safe create/update
- `GET /api/milk`, `POST /api/milk`, `PATCH /api/milk/[id]` — Farm-wide milk production
- `GET /api/animals/[id]/timeline` — Unified chronological animal activity timeline
- `GET /api/reminders`, `POST /api/reminders`, `PATCH /api/reminders/[id]`, `DELETE /api/reminders/[id]` — Reminders CRUD
- `GET /api/assistant`, `POST /api/assistant` — Voice/chat NLU interpretation & confirmed action execution

---

## Known Limitations

- **Browser Speech Recognition**: Live microphone dictation relies on the browser Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`), which works best in Chrome, Edge, and Android Chrome. Unsupported browsers (such as some desktop Firefox setups) automatically fall back to text input.
- **Notification Delivery**: Reminders are tracked in SQLite and highlighted in the UI (`Pending` / `Overdue`), without push/SMS notification delivery.
- **Single Daily Milk Entry**: Milk records enforce one combined daily record per animal per date (offering an explicit confirmation prompt to update the daily total on duplicate dates) rather than separate morning/evening sessions.
- **Automatic language detection**: Cloud transcription is recommended for hands-free Hindi/Gujarati auto-detection. Without cloud transcription credentials, browser recognition uses the selected locale (Hindi is the default locale in Auto mode); manually select Gujarati for the browser-only fallback.


### Historical Assistant Queries

- "What happened to Gauri last week?" searches the previous seven complete days (yesterday back through seven days ago).
- "What happened to Gauri in the past 7 days?" searches the trailing seven days including today.
- The assistant includes dates with retrieved entries and does not substitute today's records when a requested range is empty.
- Date-range retrieval is based on records saved in this SQLite database; it cannot recover events that were never logged.
