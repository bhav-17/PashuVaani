import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

export interface SqliteStatement {
  get(...params: unknown[]): unknown;
  all(...params: unknown[]): unknown[];
  run(...params: unknown[]): {
    changes: number | bigint;
    lastInsertRowid: number | bigint;
  };
}

export interface SqliteConnection {
  exec(sql: string): void;
  prepare(sql: string): SqliteStatement;
}

const SCHEMA_VERSION = 3;

// Demo data is enabled by default only in non-production environments.
// Production must opt in explicitly so a fresh deployment never invents a herd.
function shouldSeedDemoData(): boolean {
  const configured = process.env.PASHUVAANI_SEED_DEMO_DATA?.trim().toLowerCase();
  if (configured === "true") return true;
  if (configured === "false") return false;
  return process.env.NODE_ENV !== "production";
}

const globalForDb = globalThis as unknown as {
  __pashuvaaniDb?: SqliteConnection;
  __pashuvaaniSchemaVersion?: number;
};

function resolveDbPath(): string {
  const configured = process.env.PASHUVAANI_DB_PATH?.trim();
  if (configured) {
    return path.isAbsolute(configured)
      ? configured
      : path.resolve(/* turbopackIgnore: true */ process.cwd(), configured);
  }
  return path.resolve(process.cwd(), "data", "pashuvaani.db");
}

function openSqlite(dbPath: string): SqliteConnection {
  // Prefer Node's built-in synchronous SQLite engine (Node 22.5+ / Node 26),
  // which works cleanly without native C++ build toolchains while staying 100% SQLite.
  return new DatabaseSync(dbPath) as unknown as SqliteConnection;
}

function initializeSchema(db: SqliteConnection) {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS animals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      tag_number TEXT NOT NULL UNIQUE COLLATE NOCASE,
      species TEXT NOT NULL,
      breed TEXT NOT NULL DEFAULT '',
      gender TEXT NOT NULL DEFAULT 'Female',
      date_of_birth TEXT,
      age_months INTEGER,
      weight_kg REAL,
      photo_url TEXT,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS health_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      animal_id INTEGER NOT NULL,
      record_date TEXT NOT NULL,
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      is_serious INTEGER NOT NULL DEFAULT 0,
      vet_name TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (animal_id) REFERENCES animals(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_health_animal_date
      ON health_records(animal_id, record_date DESC);

    CREATE TABLE IF NOT EXISTS milk_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      animal_id INTEGER NOT NULL,
      record_date TEXT NOT NULL,
      quantity_litres REAL NOT NULL,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (animal_id, record_date),
      FOREIGN KEY (animal_id) REFERENCES animals(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_milk_date
      ON milk_records(record_date DESC);

    CREATE TABLE IF NOT EXISTS reminders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      animal_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      due_date TEXT NOT NULL,
      notes TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      completed_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (animal_id) REFERENCES animals(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_reminders_due_status
      ON reminders(status, due_date ASC);

    CREATE TABLE IF NOT EXISTS farm_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      farm_name TEXT NOT NULL DEFAULT 'Narmada Homestead Dairy',
      farmer_name TEXT NOT NULL DEFAULT 'Kisan Parivar',
      village_location TEXT NOT NULL DEFAULT 'Anand, Gujarat',
      default_language TEXT NOT NULL DEFAULT 'en',
      speech_enabled INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS assistant_turns (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      animal_id INTEGER,
      user_text TEXT NOT NULL,
      cleaned_transcript TEXT,
      reply TEXT NOT NULL,
      language TEXT NOT NULL DEFAULT 'en',
      intent TEXT NOT NULL DEFAULT 'clarify',
      ai_mode TEXT NOT NULL DEFAULT 'local-nlu',
      facts_json TEXT NOT NULL DEFAULT '[]',
      safety_notice TEXT,
      action_status TEXT,
      pending_action_json TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (animal_id) REFERENCES animals(id) ON DELETE SET NULL
    );

    CREATE INDEX IF NOT EXISTS idx_assistant_turns_created
      ON assistant_turns(created_at DESC, id DESC);
  `);

  // Additive migration for pending assistant actions in existing local databases.
  const assistantColumns = db
    .prepare("PRAGMA table_info(assistant_turns)")
    .all() as Array<{ name: string }>;
  if (!assistantColumns.some((column) => column.name === "pending_action_json")) {
    db.exec("ALTER TABLE assistant_turns ADD COLUMN pending_action_json TEXT");
  }
  const seedDemoData = shouldSeedDemoData();
  const settingsCount = db
    .prepare("SELECT COUNT(*) as count FROM farm_settings")
    .get() as { count: number };

  if (settingsCount.count === 0) {
    db.prepare(
      `INSERT INTO farm_settings (id, farm_name, farmer_name, village_location, default_language, speech_enabled)
       VALUES (1, ?, ?, ?, 'en', 1)`
    ).run(
      seedDemoData ? "Narmada Homestead Dairy" : "My Farm",
      seedDemoData ? "Kisan Parivar" : "Farmer",
      seedDemoData ? "Anand, Gujarat" : ""
    );
  }

  // Seed the demo animal only in development or when explicitly opted in.
  // Production deployments must not create fictional animals or records.
  const animalCount = db
    .prepare("SELECT COUNT(*) as count FROM animals")
    .get() as { count: number };

  if (seedDemoData && animalCount.count === 0) {
    db.prepare(
      `INSERT INTO animals (
        name, tag_number, species, breed, gender, age_months, weight_kg, photo_url, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      "Gauri",
      "COW-001",
      "Cow",
      "Gir",
      "Female",
      48,
      410,
      "/images/gauri-gir.jpg",
      "Indigenous Gir dairy cow registered in the homestead herd."
    );
  }
}

export function getDb(): SqliteConnection {
  if (!globalForDb.__pashuvaaniDb) {
    const dbPath = resolveDbPath();
    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const db = openSqlite(dbPath);
    initializeSchema(db);
    globalForDb.__pashuvaaniDb = db;
    globalForDb.__pashuvaaniSchemaVersion = SCHEMA_VERSION;
  } else if (globalForDb.__pashuvaaniSchemaVersion !== SCHEMA_VERSION) {
    initializeSchema(globalForDb.__pashuvaaniDb);
    globalForDb.__pashuvaaniSchemaVersion = SCHEMA_VERSION;
  }
  return globalForDb.__pashuvaaniDb;
}
