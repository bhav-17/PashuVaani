# PashuVaani — Voice-First AI Livestock Companion

**Core identity:** Intelligence. **Primary experience:** Voice.

PashuVaani is a voice-first livestock management and animal-care companion built with Next.js App Router, TypeScript, Tailwind CSS, Recharts, and Node.js's built-in SQLite engine. Farmers can speak naturally (or type when voice recognition is unavailable) to log health observations, record daily milk yields, schedule reminders, and ask historical questions backed by real database records.

---

## Prototype Scope

PashuVaani is intentionally focused on one end-to-end task: **recording and recalling daily dairy milk entries by voice**.

1. **Speak first:** farmers say a natural phrase such as "Gauri ne aaj 8 litre doodh diya".
2. **OpenAI understanding:** OpenAI interprets natural speech, corrects transcription errors, and extracts the animal, quantity, date, and intent. Browser/local fallback remains available without an API key.
3. **Confirm before saving:** the farmer reviews the extracted milk entry before it is written to SQLite.
4. **Recall from memory:** ask how much milk an animal gave yesterday or last week; answers are grounded in saved records.
5. **Simple supporting screens:** basic animal profiles and a read-only milk record history.

The voice assistant supports **automatic Hindi, Gujarati, and Indian English detection**, plus a manual language override. OpenAI transcribes the original speech, detects the language, interprets the farmer's intent, and generates replies in that language for both on-screen text and speech.

OpenAI is the only cloud AI provider: it handles audio transcription, structured intent understanding, transcript correction, grounded reply generation, and speech synthesis. The model detects Hindi, Gujarati, Indian English, and mixed-language speech from the audio when Auto mode is selected. Browser speech recognition and browser speech synthesis remain no-key fallbacks so the prototype can still start without credentials.

Configure `OPENAI_API_KEY` to enable the complete cloud voice experience. Set `PASHUVAANI_ENABLE_GPT_ASSIST=false` to disable OpenAI intent understanding and reply enhancement; cloud transcription and TTS still use OpenAI when configured.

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

The SQLite database is automatically initialized at `data/pashuvaani.db` on first request, preserving any existing data. Development environments seed the demo farm and **Gauri (`COW-001`)** on an empty database; production does not create a demo animal unless `PASHUVAANI_SEED_DEMO_DATA=true` is explicitly set. Set `PASHUVAANI_SEED_DEMO_DATA=false` to disable demo seeding in every environment.

### Animal Photo Storage

Local development stores animal photos under a farm-specific directory in `public/uploads`. Uploads are authenticated, validated against their actual file signatures, limited to 6 MB, and isolated by farm.

Local filesystem uploads are disabled in production by default because serverless filesystems are not durable. Set `PASHUVAANI_ALLOW_LOCAL_UPLOADS=true` only on a self-hosted deployment with a persistent writable volume.

For Netlify, configure an S3-compatible object store such as Cloudflare R2 or AWS S3 using `S3_ENDPOINT`, `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, and `S3_PUBLIC_BASE_URL`. The server signs uploads with AWS Signature V4 and returns the configured public object URL. Keep credentials server-side; never expose them through `NEXT_PUBLIC_*` variables. The provider bucket or CDN must be configured to serve the uploaded objects publicly (or be paired with a signed-download strategy before using private buckets).

### Production Build

```bash
npm run typecheck
npm run lint
npm run build
npm start
```

---

## OpenAI Voice & AI Configuration

Copy `.env.example` to `.env.local` to enable OpenAI transcription, understanding, and speech:

```bash
cp .env.example .env.local
```

Supported environment variables:
- `PASHUVAANI_DB_PATH` — Optional SQLite path override (defaults to `./data/pashuvaani.db`)
- `OPENAI_API_KEY` — Required for OpenAI-powered cloud voice and intelligence
- `OPENAI_BASE_URL` — OpenAI API base URL (defaults to the official API)
- `OPENAI_TRANSCRIBE_MODEL` — Audio transcription model (defaults to `gpt-4o-mini-transcribe`)
- `OPENAI_MODEL` — Structured intent understanding and grounded reply model (defaults to `gpt-4o-mini`)
- `OPENAI_TTS_MODEL` — Spoken response model (defaults to `gpt-4o-mini-tts`)
- `OPENAI_TTS_VOICE` — Voice selection (defaults to `coral`)
- `PASHUVAANI_ENABLE_GPT_ASSIST=false` — Disable OpenAI intent understanding and reply enhancement while retaining OpenAI transcription/TTS

Without an API key, the app still starts and uses browser speech features where supported. Cloud transcription and OpenAI TTS require a valid OpenAI API key and are billed according to OpenAI API pricing.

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

### Turso / libSQL (migration in progress)

The application currently defaults to local SQLite. The Turso HTTP client and schema migration command are being introduced before the application data repositories are converted to asynchronous queries. **Do not set the provider to Turso for a live app yet.**

To prepare a Turso database after creating it in the Turso dashboard:

1. Set `PASHUVAANI_DATABASE_PROVIDER=turso`.
2. Set `TURSO_DATABASE_URL=libsql://your-database-org.turso.io`.
3. Set `TURSO_AUTH_TOKEN` to a database-scoped token.
4. Run `npm run db:migrate:turso` to apply the versioned baseline schema.

Authentication/session flows, animal CRUD/profile, and farm settings now use the provider-neutral async database adapter. Milk, health, reminders, dashboard, voice-assistant, upload, and remaining data paths still include synchronous SQLite repositories. **Do not set the provider to Turso for a live app yet.** The following commands prepare and validate a data migration, but the runtime repository conversion is still in progress.

#### Safe SQLite-to-Turso migration preparation

1. Create and verify a local snapshot before changing providers:

   ```bash
   npm run db:backup:sqlite -- --output ./backups/pashuvaani-before-turso.sqlite
   ```

2. Create a new, empty Turso database and set `PASHUVAANI_DATABASE_PROVIDER=turso`, `TURSO_DATABASE_URL`, and `TURSO_AUTH_TOKEN`. Keep `PASHUVAANI_DB_PATH` pointing at the SQLite source file.

3. Apply the versioned schema, then import into the empty target:

   ```bash
   npm run db:migrate:turso
   npm run db:import:turso -- --source ./data/pashuvaani.db --confirm-empty-target
   ```

4. Compare every application table and foreign-key check:

   ```bash
   npm run db:verify:turso -- --source ./data/pashuvaani.db
   ```

The importer refuses a target containing application rows and preserves existing IDs. Keep the original SQLite database and its verified backup untouched until the migration has been independently checked. These utilities do **not** mean the app can yet run against Turso: finish the async repository conversion and deployment smoke tests first.
