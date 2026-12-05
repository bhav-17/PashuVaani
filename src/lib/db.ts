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

const SCHEMA_VERSION = 8;

export const LEGACY_FARM_ID = "legacy-farm";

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

  // Additive tenancy foundation. Existing V1 data is assigned to one stable
  // legacy farm so the transition never drops or silently reassigns records.
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL COLLATE NOCASE UNIQUE,
      email_verified INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS farms (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      location TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS farm_members (
      farm_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'owner'
        CHECK (role IN ('owner', 'manager', 'worker', 'vet')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (farm_id, user_id),
      FOREIGN KEY (farm_id) REFERENCES farms(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS farm_profiles (
      farm_id TEXT PRIMARY KEY,
      farmer_name TEXT NOT NULL DEFAULT '',
      default_language TEXT NOT NULL DEFAULT 'en',
      speech_enabled INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (farm_id) REFERENCES farms(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS farm_audit_logs (
      id TEXT PRIMARY KEY,
      farm_id TEXT NOT NULL,
      actor_user_id TEXT,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT,
      metadata_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (farm_id) REFERENCES farms(id) ON DELETE CASCADE,
      FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE INDEX IF NOT EXISTS idx_farm_audit_logs_farm_created
      ON farm_audit_logs(farm_id, created_at DESC, id DESC);
    CREATE INDEX IF NOT EXISTS idx_farm_audit_logs_actor
      ON farm_audit_logs(actor_user_id, created_at DESC);
  `);

  const ensureFarmIdColumn = (table: string) => {
    const columns = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
    if (!columns.some((column) => column.name === 'farm_id')) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN farm_id TEXT REFERENCES farms(id)`);
    }
  };

  const farmOwnedTables = ['animals', 'health_records', 'milk_records', 'reminders', 'assistant_turns'];
  for (const table of farmOwnedTables) ensureFarmIdColumn(table);

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(`INSERT OR IGNORE INTO farms (id, name, location)
      SELECT ?, farm_name, village_location FROM farm_settings WHERE id = 1`).run(LEGACY_FARM_ID);
    db.prepare(`INSERT OR IGNORE INTO farms (id, name, location) VALUES (?, 'My Farm', '')`).run(LEGACY_FARM_ID);

    for (const table of farmOwnedTables) {
      db.prepare(`UPDATE ${table} SET farm_id = ? WHERE farm_id IS NULL`).run(LEGACY_FARM_ID);
    }

    db.prepare(`INSERT OR IGNORE INTO farm_profiles (farm_id, farmer_name, default_language, speech_enabled)
      SELECT ?, farmer_name, default_language, speech_enabled FROM farm_settings WHERE id = 1`).run(LEGACY_FARM_ID);
    db.prepare('INSERT OR IGNORE INTO farm_profiles (farm_id) VALUES (?)').run(LEGACY_FARM_ID);

    db.exec(`
      CREATE INDEX IF NOT EXISTS idx_animals_farm_id ON animals(farm_id, id);
      CREATE INDEX IF NOT EXISTS idx_health_farm_id ON health_records(farm_id, record_date DESC);
      CREATE INDEX IF NOT EXISTS idx_milk_farm_id ON milk_records(farm_id, record_date DESC);
      CREATE INDEX IF NOT EXISTS idx_reminders_farm_id ON reminders(farm_id, due_date ASC);
      CREATE INDEX IF NOT EXISTS idx_assistant_farm_id ON assistant_turns(farm_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_farm_members_user ON farm_members(user_id, farm_id);
    `);
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }

  // Authentication storage is separate from farm membership. Session secrets are
  // stored only as SHA-256 hashes; the browser receives the opaque raw token.
  const userColumns = db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>;
  if (!userColumns.some((column) => column.name === 'password_hash')) {
    db.exec('ALTER TABLE users ADD COLUMN password_hash TEXT');
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS user_sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      last_seen_at TEXT NOT NULL DEFAULT (datetime('now')),
      user_agent TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      consumed_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS email_verification_tokens (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      consumed_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_email_verification_user
      ON email_verification_tokens(user_id, expires_at);
    CREATE INDEX IF NOT EXISTS idx_email_verification_expiry
      ON email_verification_tokens(expires_at);

    CREATE INDEX IF NOT EXISTS idx_user_sessions_user ON user_sessions(user_id, expires_at);
    CREATE INDEX IF NOT EXISTS idx_user_sessions_expiry ON user_sessions(expires_at);
    CREATE INDEX IF NOT EXISTS idx_password_reset_user ON password_reset_tokens(user_id, expires_at);
    CREATE INDEX IF NOT EXISTS idx_password_reset_expiry ON password_reset_tokens(expires_at);
  `);

  const sessionColumns = db.prepare("PRAGMA table_info(user_sessions)").all() as Array<{ name: string }>;
  if (!sessionColumns.some((column) => column.name === "active_farm_id")) {
    db.exec("ALTER TABLE user_sessions ADD COLUMN active_farm_id TEXT REFERENCES farms(id)");
  }
  db.exec("CREATE INDEX IF NOT EXISTS idx_user_sessions_active_farm ON user_sessions(active_farm_id)");

  db.exec(`
    CREATE TABLE IF NOT EXISTS auth_rate_limits (
      key_hash TEXT PRIMARY KEY,
      window_started_at INTEGER NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      blocked_until INTEGER,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_auth_rate_limits_blocked
      ON auth_rate_limits(blocked_until);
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
        name, tag_number, species, breed, gender, age_months, weight_kg, photo_url, notes, farm_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      "Gauri",
      "COW-001",
      "Cow",
      "Gir",
      "Female",
      48,
      410,
      "/images/gauri-gir.jpg",
      "Indigenous Gir dairy cow registered in the homestead herd.",
      LEGACY_FARM_ID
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
