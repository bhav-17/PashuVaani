# PashuVaani — Voice-First AI Livestock Companion

**Core identity:** Intelligence. **Primary experience:** Voice.

PashuVaani is a voice-first livestock management and animal-care companion built with Next.js App Router, TypeScript, Tailwind CSS, Recharts, and Node.js's built-in SQLite engine. Farmers can speak naturally (or type when voice recognition is unavailable) to log health observations, record daily milk yields, schedule reminders, and ask historical questions backed by real database records.

---

## Core Features

1. **Voice Livestock Assistant (`/assistant` & Dashboard Spotlight)**
   - Browser-native **Web Speech API** (`SpeechRecognition` / `webkitSpeechRecognition`) with microphone permission handling, live listening pulse, interim transcript preview, and spoken replies via `speechSynthesis` (with mute toggle).
   - Local intent parsing recognizes common farm-care phrases across nine Indian language scripts; localized assistant reply templates are currently strongest in **English (`en-IN`)** and **Hindi (`hi-IN`)**. Text input is always available.
   - **Confirmation-before-save workflow**: extracts structured animal, category, quantity, and date details for confirmation before writing to SQLite.
   - **Contextual Memory & Grounded Retrieval**: queries actual SQLite records first and displays verified database facts used in each answer.
   - **Zero-Key Operation**: recording, local intent parsing, confirmation, and database retrieval work without paid AI API keys. Browser microphone recognition depends on browser support and may require an internet connection; text input remains the reliable fallback.

2. **Farm Dashboard (`/`)**
   - Real SQLite-backed KPIs (total animals + species breakdown, today's milk production, recorded-day average, pending/overdue reminders, and recent health alerts).
   - Interactive 14-day Recharts milk production area chart.
   - Embedded Voice Assistant spotlight and quick actions.

3. **Animal Management & Chronological Activity Timeline (`/animals`, `/animals/new`, `/animals/[id]`)**
   - Register animals with tag uniqueness validation, search by name/tag/breed, and filter by species.
   - Individual animal profiles combining a unified chronological **Activity Timeline** (health, milk, reminder creation, and completion linked to source records), health history, milk charts, reminders, and animal-focused voice chat.
   - Initial database seed includes **Gauri** (`COW-001`, Cow, Gir, Female, ID `1`) so demonstrations work immediately without fabricated statistics.

4. **Health Records (`/health`)**
   - Categories: `General Observation`, `Symptoms`, `Vaccination`, `Treatment`, `Veterinary Visit`, `Other`.
   - Search, animal filter, category filter, and explicit veterinary safety guidance for serious symptoms (never invents diagnoses or prescriptions).

5. **Milk Production Management (`/milk`)**
   - Daily milk recording with duplicate-date conflict protection (prompts before replacing an existing daily total for the same animal & date).
   - Tracks daily yield, cumulative total, per-recorded-day average, and 14-day trends.

6. **Care Reminders (`/reminders`)**
   - Categories: `Vaccination`, `Deworming`, `Veterinary Appointment`, `Medicine`, `General Care`, `Other`.
   - Supports creating, completing, reopening, rescheduling, deleting, and filtering by `Pending`, `Overdue`, `Completed`, or `All`.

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

Copy `.env.example` to `.env.local` only if you want optional server-side LLM phrasing on top of verified database context:

```bash
cp .env.example .env.local
```

Supported environment variables:
- `PASHUVAANI_DB_PATH` — Optional SQLite path override (defaults to `./data/pashuvaani.db`)
- `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `OPENAI_MODEL` — Optional OpenAI-compatible chat endpoint
- `GEMINI_API_KEY`, `GEMINI_MODEL` — Optional Google Gemini endpoint

If no API keys are provided, PashuVaani automatically runs in **Local NLU** mode with recording, retrieval, and confirmation capabilities. This removes the need for paid AI services; it does not guarantee offline microphone transcription because browser speech recognition may use network services.

---

## Docker Setup (Persistent SQLite Volume)

```bash
docker compose up --build
```

SQLite data is persisted in the named Docker volume `pashuvaani_data` mounted at `/app/data`. Uploaded animal photos are persisted separately in `pashuvaani_uploads` mounted at `/app/public/uploads`. Docker manages both volumes across container restarts.

---

## Live Demonstration Script

1. **Open Dashboard (`/`)**: Verify real farm metrics and registered cow **Gauri (`COW-001`)**.
2. **Log Health Observation via Voice/Text**: Say `"Today Gauri is not eating properly."` -> Review extracted card (`Gauri`, `Symptoms`) -> Click **Confirm & Save**.
3. **Record Daily Milk**: Say `"Gauri gave 8 litres of milk today."` -> Review extracted card -> Click **Confirm & Save**.
4. **Create Reminder**: Say `"Remind me to take Gauri for a veterinary checkup tomorrow."` -> Review extracted card -> Click **Confirm & Save**.
5. **Recall Today's Events**: Ask `"What happened to Gauri today?"` -> Assistant retrieves both the health observation and milk entry from SQLite.
6. **Recall Historical Events**: Ask `"What happened to Gauri last week?"` -> Assistant searches the previous seven complete days and returns dated health, milk, and care records from SQLite (or clearly says when none exist).
7. **Test Honest Trend Comparison**: Ask `"Has Gauri's milk production changed?"` -> Assistant reports the exact single recorded entry and explains honestly that more historical days are needed to compare a trend.
8. **Inspect Animal Profile (`/animals/1`)**: View Gauri's health history, milk records, reminders, and unified Activity Timeline.
9. **Open Reminders Page (`/reminders`)**: View, complete, reschedule, or delete the newly created veterinary checkup reminder.

---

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
