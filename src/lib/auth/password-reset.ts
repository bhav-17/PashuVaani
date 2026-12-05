import { createHash, randomBytes, randomUUID } from "node:crypto";
import { getAppDatabase } from "@/lib/db/async-database";
import { getDb } from "../db.ts";

export const PASSWORD_RESET_TOKEN_TTL_MS = 60 * 60 * 1000;

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function createPasswordResetToken(
  userId: string,
  now = Date.now()
): { token: string; expiresAt: string } {
  const db = getDb();
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(now + PASSWORD_RESET_TOKEN_TTL_MS).toISOString();

  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare(
      "DELETE FROM password_reset_tokens WHERE user_id = ? AND consumed_at IS NULL"
    ).run(userId);
    db.prepare(
      `INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at)
       VALUES (?, ?, ?, ?)`
    ).run(randomUUID(), userId, hashToken(token), expiresAt);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }

  return { token, expiresAt };
}

export function consumePasswordResetToken(
  token: string,
  passwordHash: string,
  now = Date.now()
): boolean {
  if (!token || token.length > 256 || !passwordHash) return false;

  const db = getDb();
  db.exec("BEGIN IMMEDIATE");
  try {
    const row = db.prepare(
      `SELECT id, user_id, expires_at, consumed_at
       FROM password_reset_tokens
       WHERE token_hash = ?
       LIMIT 1`
    ).get(hashToken(token)) as
      | { id: string; user_id: string; expires_at: string; consumed_at: string | null }
      | undefined;

    if (!row || row.consumed_at || Date.parse(row.expires_at) <= now) {
      db.exec("COMMIT");
      return false;
    }

    const result = db.prepare(
      "UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?"
    ).run(passwordHash, row.user_id);
    if (result.changes !== 1) {
      db.exec("ROLLBACK");
      return false;
    }

    const consumed = db.prepare(
      `UPDATE password_reset_tokens
       SET consumed_at = ?
       WHERE id = ? AND consumed_at IS NULL AND expires_at > ?`
    ).run(new Date(now).toISOString(), row.id, new Date(now).toISOString());
    if (consumed.changes !== 1) {
      db.exec("ROLLBACK");
      return false;
    }

    // A password change invalidates every active browser session for the account.
    db.prepare("DELETE FROM user_sessions WHERE user_id = ?").run(row.user_id);
    db.prepare(
      "DELETE FROM password_reset_tokens WHERE user_id = ? AND id <> ? AND consumed_at IS NULL"
    ).run(row.user_id, row.id);

    db.exec("COMMIT");
    return true;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export async function createPasswordResetTokenAsync(
  userId: string,
  now = Date.now()
): Promise<{ token: string; expiresAt: string }> {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(now + PASSWORD_RESET_TOKEN_TTL_MS).toISOString();
  await getAppDatabase().transaction(async (transaction) => {
    await transaction.execute(
      "DELETE FROM password_reset_tokens WHERE user_id = ? AND consumed_at IS NULL",
      [userId]
    );
    await transaction.execute(
      `INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at)
       VALUES (?, ?, ?, ?)`,
      [randomUUID(), userId, hashToken(token), expiresAt]
    );
  });
  return { token, expiresAt };
}

export async function consumePasswordResetTokenAsync(
  token: string,
  passwordHash: string,
  now = Date.now()
): Promise<boolean> {
  if (!token || token.length > 256 || !passwordHash) return false;
  return getAppDatabase().transaction(async (transaction) => {
    const row = await transaction.queryOne<{
      id: string;
      user_id: string;
      expires_at: string;
      consumed_at: string | null;
    }>(
      `SELECT id, user_id, expires_at, consumed_at
       FROM password_reset_tokens WHERE token_hash = ? LIMIT 1`,
      [hashToken(token)]
    );
    if (!row || row.consumed_at || Date.parse(row.expires_at) <= now) return false;

    const user = await transaction.execute(
      "UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?",
      [passwordHash, row.user_id]
    );
    if (user.rowsAffected !== 1) return false;

    const consumed = await transaction.execute(
      `UPDATE password_reset_tokens
       SET consumed_at = ?
       WHERE id = ? AND consumed_at IS NULL AND expires_at > ?`,
      [new Date(now).toISOString(), row.id, new Date(now).toISOString()]
    );
    if (consumed.rowsAffected !== 1) return false;

    await transaction.execute("DELETE FROM user_sessions WHERE user_id = ?", [row.user_id]);
    await transaction.execute(
      "DELETE FROM password_reset_tokens WHERE user_id = ? AND id <> ? AND consumed_at IS NULL",
      [row.user_id, row.id]
    );
    return true;
  });
}
