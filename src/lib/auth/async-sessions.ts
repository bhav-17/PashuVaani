import { getAppDatabase, type AsyncDatabase } from "../db/async-database.ts";

export interface AsyncSessionUser {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  sessionId: string;
}

export interface AsyncAuthenticatedFarmContext {
  user: {
    id: string;
    name: string;
    email: string;
    emailVerified: boolean;
  };
  farm: {
    id: string;
    name: string;
    location: string;
    role: "owner" | "manager" | "worker" | "vet";
  };
}

export async function createSessionRecordAsync(
  input: {
    id: string;
    userId: string;
    tokenHash: string;
    expiresAt: string;
    userAgent?: string | null;
  },
  database: AsyncDatabase = getAppDatabase()
): Promise<void> {
  await database.transaction(async (transaction) => {
    const membership = await transaction.queryOne<{ farm_id: string }>(
      "SELECT farm_id FROM farm_members WHERE user_id = ? ORDER BY created_at ASC LIMIT 1",
      [input.userId]
    );
    await transaction.execute(
      `INSERT INTO user_sessions
        (id, user_id, token_hash, expires_at, user_agent, active_farm_id)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        input.id,
        input.userId,
        input.tokenHash,
        input.expiresAt,
        input.userAgent?.slice(0, 512) ?? null,
        membership?.farm_id ?? null,
      ]
    );
  });
}

export async function findSessionUserByTokenHashAsync(
  tokenHash: string,
  nowIso: string,
  database: AsyncDatabase = getAppDatabase()
): Promise<AsyncSessionUser | null> {
  return database.transaction(async (transaction) => {
    const row = await transaction.queryOne<{
      id: string;
      name: string;
      email: string;
      email_verified: number;
      session_id: string;
    }>(
      `SELECT u.id, u.name, u.email, u.email_verified, s.id AS session_id
       FROM user_sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ?
       LIMIT 1`,
      [tokenHash, nowIso]
    );
    if (!row) return null;
    await transaction.execute(
      "UPDATE user_sessions SET last_seen_at = datetime('now') WHERE id = ?",
      [row.session_id]
    );
    return {
      id: row.id,
      name: row.name,
      email: row.email,
      emailVerified: Boolean(row.email_verified),
      sessionId: row.session_id,
    };
  });
}

export async function findFarmContextByTokenHashAsync(
  tokenHash: string,
  nowIso: string,
  database: AsyncDatabase = getAppDatabase()
): Promise<AsyncAuthenticatedFarmContext | null> {
  return database.transaction(async (transaction) => {
    const row = await transaction.queryOne<{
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
       LIMIT 1`,
      [tokenHash, nowIso]
    );
    if (!row) return null;
    await transaction.execute(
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
  });
}

export async function deleteSessionByTokenHashAsync(
  tokenHash: string,
  database: AsyncDatabase = getAppDatabase()
): Promise<void> {
  await database.execute("DELETE FROM user_sessions WHERE token_hash = ?", [tokenHash]);
}

export async function setActiveFarmByTokenHashAsync(
  tokenHash: string,
  farmId: string,
  nowIso: string,
  database: AsyncDatabase = getAppDatabase()
): Promise<boolean> {
  const result = await database.execute(
    `UPDATE user_sessions
     SET active_farm_id = ?, last_seen_at = datetime('now')
     WHERE token_hash = ?
       AND expires_at > ?
       AND EXISTS (
         SELECT 1 FROM farm_members
         WHERE farm_members.user_id = user_sessions.user_id
           AND farm_members.farm_id = ?
       )`,
    [farmId, tokenHash, nowIso, farmId]
  );
  return result.rowsAffected > 0;
}
