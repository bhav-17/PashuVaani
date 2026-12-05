import { createHash, randomBytes, randomUUID } from "node:crypto";
import { getDb } from "../db.ts";
import { getAppDatabase } from "../db/async-database.ts";

export async function getCookieStore() {
  const { cookies } = await import("next/headers");
  return cookies();
}

const SESSION_COOKIE_NAME = "pashuvaani_session";
export const SESSION_DURATION_MS = 30 * 24 * 60 * 60 * 1000;

export interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
}

interface SessionUserRow {
  id: string;
  name: string;
  email: string;
  email_verified: number;
  session_id: string;
}

export interface AuthenticatedFarmContext {
  user: AuthenticatedUser;
  farm: {
    id: string;
    name: string;
    location: string;
    role: "owner" | "manager" | "worker" | "vet";
  };
}

function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function createUserSession(
  userId: string,
  userAgent?: string | null
): Promise<string> {
  const db = getDb();
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DURATION_MS).toISOString();

  db.prepare("DELETE FROM user_sessions WHERE expires_at <= ?").run(
    new Date().toISOString()
  );
  db.prepare("DELETE FROM password_reset_tokens WHERE expires_at <= ?").run(
    new Date().toISOString()
  );
  const membership = db
    .prepare("SELECT farm_id FROM farm_members WHERE user_id = ? ORDER BY created_at ASC LIMIT 1")
    .get(userId) as { farm_id: string } | undefined;

  db.prepare(
    `INSERT INTO user_sessions (id, user_id, token_hash, expires_at, user_agent, active_farm_id)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(
    randomUUID(),
    userId,
    hashSessionToken(token),
    expiresAt,
    userAgent?.slice(0, 512) ?? null,
    membership?.farm_id ?? null
  );

  const cookieStore = await getCookieStore();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure:
      process.env.NODE_ENV === "production" &&
      process.env.PASHUVAANI_COOKIE_SECURE?.trim().toLowerCase() !== "false",
    sameSite: "lax",
    path: "/",
    expires: new Date(expiresAt),
  });

  return expiresAt;
}

export async function getAuthenticatedUser(): Promise<AuthenticatedUser | null> {
  const cookieStore = await getCookieStore();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;

  const db = getDb();
  const row = db
    .prepare(
      `SELECT u.id, u.name, u.email, u.email_verified, s.id AS session_id
       FROM user_sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ?
       LIMIT 1`
    )
    .get(hashSessionToken(token), new Date().toISOString()) as
    | SessionUserRow
    | undefined;

  if (!row) {
    cookieStore.delete(SESSION_COOKIE_NAME);
    return null;
  }

  db.prepare("UPDATE user_sessions SET last_seen_at = datetime('now') WHERE id = ?").run(
    row.session_id
  );

  return {
    id: row.id,
    name: row.name,
    email: row.email,
    emailVerified: Boolean(row.email_verified),
  };
}

export async function destroyUserSession(): Promise<void> {
  const cookieStore = await getCookieStore();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;

  if (token) {
    getDb()
      .prepare("DELETE FROM user_sessions WHERE token_hash = ?")
      .run(hashSessionToken(token));
  }

  cookieStore.delete(SESSION_COOKIE_NAME);
}

export async function getAuthenticatedFarmContext(): Promise<AuthenticatedFarmContext | null> {
  const cookieStore = await getCookieStore();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;

  const db = getDb();
  const row = db
    .prepare(
      `SELECT
         u.id AS user_id,
         u.name AS user_name,
         u.email AS user_email,
         u.email_verified,
         s.id AS session_id,
         f.id AS farm_id,
         f.name AS farm_name,
         f.location AS farm_location,
         fm.role AS farm_role
       FROM user_sessions s
       JOIN users u ON u.id = s.user_id
       JOIN farm_members fm ON fm.user_id = u.id AND fm.farm_id = s.active_farm_id
       JOIN farms f ON f.id = fm.farm_id
       WHERE s.token_hash = ? AND s.expires_at > ?
       LIMIT 1`
    )
    .get(hashSessionToken(token), new Date().toISOString()) as
    | {
        user_id: string;
        user_name: string;
        user_email: string;
        email_verified: number;
        session_id: string;
        farm_id: string;
        farm_name: string;
        farm_location: string;
        farm_role: "owner" | "manager" | "worker" | "vet";
      }
    | undefined;

  if (!row) return null;

  db.prepare("UPDATE user_sessions SET last_seen_at = datetime('now') WHERE id = ?").run(
    row.session_id
  );

  return {
    user: {
      id: row.user_id,
      name: row.user_name,
      email: row.user_email,
      emailVerified: Boolean(row.email_verified),
    },
    farm: {
      id: row.farm_id,
      name: row.farm_name,
      location: row.farm_location,
      role: row.farm_role,
    },
  };
}

export async function setActiveFarmForCurrentSession(farmId: string): Promise<boolean> {
  const cookieStore = await getCookieStore();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return false;

  const result = getDb()
    .prepare(
      `UPDATE user_sessions
       SET active_farm_id = ?, last_seen_at = datetime('now')
       WHERE token_hash = ?
         AND expires_at > ?
         AND EXISTS (
           SELECT 1 FROM farm_members
           WHERE farm_members.user_id = user_sessions.user_id
             AND farm_members.farm_id = ?
         )`
    )
    .run(farmId, hashSessionToken(token), new Date().toISOString(), farmId);

  return result.changes > 0;
}


export interface CreatedSessionRecord {
  token: string;
  expiresAt: string;
}

export async function createUserSessionRecordAsync(
  userId: string,
  userAgent?: string | null
): Promise<CreatedSessionRecord> {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DURATION_MS).toISOString();
  const now = new Date().toISOString();

  await getAppDatabase().transaction(async (transaction) => {
    await transaction.execute("DELETE FROM user_sessions WHERE expires_at <= ?", [now]);
    await transaction.execute("DELETE FROM password_reset_tokens WHERE expires_at <= ?", [now]);
    const membership = await transaction.queryOne<{ farm_id: string }>(
      "SELECT farm_id FROM farm_members WHERE user_id = ? ORDER BY created_at ASC LIMIT 1",
      [userId]
    );
    await transaction.execute(
      `INSERT INTO user_sessions (id, user_id, token_hash, expires_at, user_agent, active_farm_id)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        randomUUID(),
        userId,
        hashSessionToken(token),
        expiresAt,
        userAgent?.slice(0, 512) ?? null,
        membership?.farm_id ?? null,
      ]
    );
  });

  return { token, expiresAt };
}

export async function getAuthenticatedUserByTokenAsync(
  token: string
): Promise<AuthenticatedUser | null> {
  if (!token || token.length > 256) return null;
  const db = getAppDatabase();
  const row = await db.queryOne<SessionUserRow>(
    `SELECT u.id, u.name, u.email, u.email_verified, s.id AS session_id
     FROM user_sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > ?
     LIMIT 1`,
    [hashSessionToken(token), new Date().toISOString()]
  );
  if (!row) return null;

  await db.execute(
    "UPDATE user_sessions SET last_seen_at = datetime('now') WHERE id = ?",
    [row.session_id]
  );
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    emailVerified: Boolean(row.email_verified),
  };
}

export async function getAuthenticatedFarmContextByTokenAsync(
  token: string
): Promise<AuthenticatedFarmContext | null> {
  if (!token || token.length > 256) return null;
  const db = getAppDatabase();
  const row = await db.queryOne<{
    user_id: string;
    user_name: string;
    user_email: string;
    email_verified: number;
    session_id: string;
    farm_id: string;
    farm_name: string;
    farm_location: string;
    farm_role: "owner" | "manager" | "worker" | "vet";
  }>(
    `SELECT u.id AS user_id, u.name AS user_name, u.email AS user_email,
       u.email_verified, s.id AS session_id, f.id AS farm_id,
       f.name AS farm_name, f.location AS farm_location, fm.role AS farm_role
     FROM user_sessions s
     JOIN users u ON u.id = s.user_id
     JOIN farm_members fm ON fm.user_id = u.id AND fm.farm_id = s.active_farm_id
     JOIN farms f ON f.id = fm.farm_id
     WHERE s.token_hash = ? AND s.expires_at > ?
     LIMIT 1`,
    [hashSessionToken(token), new Date().toISOString()]
  );
  if (!row) return null;

  await db.execute(
    "UPDATE user_sessions SET last_seen_at = datetime('now') WHERE id = ?",
    [row.session_id]
  );
  return {
    user: {
      id: row.user_id,
      name: row.user_name,
      email: row.user_email,
      emailVerified: Boolean(row.email_verified),
    },
    farm: {
      id: row.farm_id,
      name: row.farm_name,
      location: row.farm_location,
      role: row.farm_role,
    },
  };
}

export async function setActiveFarmForTokenAsync(
  token: string,
  farmId: string
): Promise<boolean> {
  if (!token || token.length > 256) return false;
  const result = await getAppDatabase().execute(
    `UPDATE user_sessions
     SET active_farm_id = ?, last_seen_at = datetime('now')
     WHERE token_hash = ?
       AND expires_at > ?
       AND EXISTS (
         SELECT 1 FROM farm_members
         WHERE farm_members.user_id = user_sessions.user_id
           AND farm_members.farm_id = ?
       )`,
    [farmId, hashSessionToken(token), new Date().toISOString(), farmId]
  );
  return result.rowsAffected > 0;
}

export async function destroySessionForTokenAsync(token: string): Promise<void> {
  if (!token || token.length > 256) return;
  await getAppDatabase().execute(
    "DELETE FROM user_sessions WHERE token_hash = ?",
    [hashSessionToken(token)]
  );
}

export async function createUserSessionAsync(
  userId: string,
  userAgent?: string | null
): Promise<string> {
  const record = await createUserSessionRecordAsync(userId, userAgent);
  const cookieStore = await getCookieStore();
  cookieStore.set(SESSION_COOKIE_NAME, record.token, {
    httpOnly: true,
    secure:
      process.env.NODE_ENV === "production" &&
      process.env.PASHUVAANI_COOKIE_SECURE?.trim().toLowerCase() !== "false",
    sameSite: "lax",
    path: "/",
    expires: new Date(record.expiresAt),
  });
  return record.expiresAt;
}

export async function getAuthenticatedUserAsync(): Promise<AuthenticatedUser | null> {
  const cookieStore = await getCookieStore();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  const user = await getAuthenticatedUserByTokenAsync(token);
  if (!user) cookieStore.delete(SESSION_COOKIE_NAME);
  return user;
}

export async function getAuthenticatedFarmContextAsync(): Promise<AuthenticatedFarmContext | null> {
  const cookieStore = await getCookieStore();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  const context = await getAuthenticatedFarmContextByTokenAsync(token);
  if (!context) cookieStore.delete(SESSION_COOKIE_NAME);
  return context;
}

export async function destroyUserSessionAsync(): Promise<void> {
  const cookieStore = await getCookieStore();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (token) await destroySessionForTokenAsync(token);
  cookieStore.delete(SESSION_COOKIE_NAME);
}

export async function setActiveFarmForCurrentSessionAsync(farmId: string): Promise<boolean> {
  const cookieStore = await getCookieStore();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return false;
  return setActiveFarmForTokenAsync(token, farmId);
}
