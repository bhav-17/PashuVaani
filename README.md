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

The prototype's primary language options are **Hindi and English**. The NLU contains additional phrase patterns, but those are not presented as fully supported localized experiences.

Optional GPT/Gemini phrasing and LLM intent repair are **disabled by default**. They can only be enabled explicitly with `PASHUVAANI_ENABLE_GPT_ASSIST=true` and valid provider credentials. The core demo never depends on them.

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
- `PASHUVAANI_ENABLE_GPT_ASSIST=true` — Explicit opt-in switch for optional LLM assistance (disabled by default)
- `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `OPENAI_MODEL` — Optional OpenAI-compatible chat endpoint
- `GEMINI_API_KEY`, `GEMINI_MODEL` — Optional Google Gemini endpoint

The core prototype always runs in **Local NLU** mode by default, even if provider keys happen to be present. It never requires paid AI services for milk recording or history retrieval. This removes the need for paid AI services; it does not guarantee offline microphone transcription because browser speech recognition may use network services.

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
- **Offline Local NLU Scope**: Without an external LLM API key, intent parsing handles common English, Hinglish, and Hindi phrasing patterns; highly unusual phrasing may trigger a helpful clarification prompt.


### Historical Assistant Queries

- "What happened to Gauri last week?" searches the previous seven complete days (yesterday back through seven days ago).
- "What happened to Gauri in the past 7 days?" searches the trailing seven days including today.
- The assistant includes dates with retrieved entries and does not substitute today's records when a requested range is empty.
- Date-range retrieval is based on records saved in this SQLite database; it cannot recover events that were never logged.
