import { createHash, randomBytes, randomUUID } from "node:crypto";
import { getAppDatabase, type AsyncDatabase } from "../db/async-database.ts";

export const PASSWORD_RESET_TOKEN_TTL_MS = 60 * 60 * 1000;

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function createPasswordResetTokenAsync(
  userId: string,
  now = Date.now(),
  database: AsyncDatabase = getAppDatabase()
): Promise<{ token: string; expiresAt: string }> {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(now + PASSWORD_RESET_TOKEN_TTL_MS).toISOString();

  await database.transaction(async (transaction) => {
    const user = await transaction.queryOne<{ id: string }>(
      "SELECT id FROM users WHERE id = ? LIMIT 1",
      [userId]
    );
    if (!user) throw new Error("Cannot issue a password reset token for an unknown user.");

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
  now = Date.now(),
  database: AsyncDatabase = getAppDatabase()
): Promise<boolean> {
  if (!token || token.length > 256 || !passwordHash) return false;
  const nowIso = new Date(now).toISOString();

  return database.transaction(async (transaction) => {
    const row = await transaction.queryOne<{
      id: string;
      user_id: string;
      expires_at: string;
      consumed_at: string | null;
    }>(
      `SELECT id, user_id, expires_at, consumed_at
       FROM password_reset_tokens
       WHERE token_hash = ?
       LIMIT 1`,
      [hashToken(token)]
    );
    if (!row || row.consumed_at || Date.parse(row.expires_at) <= now) return false;

    const consumed = await transaction.execute(
      `UPDATE password_reset_tokens
       SET consumed_at = ?
       WHERE id = ? AND consumed_at IS NULL AND expires_at > ?`,
      [nowIso, row.id, nowIso]
    );
    if (consumed.rowsAffected !== 1) return false;

    const updated = await transaction.execute(
      "UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?",
      [passwordHash, row.user_id]
    );
    if (updated.rowsAffected !== 1) {
      throw new Error("Password reset token references a missing user.");
    }

    await transaction.execute("DELETE FROM user_sessions WHERE user_id = ?", [row.user_id]);
    await transaction.execute(
      "DELETE FROM password_reset_tokens WHERE user_id = ? AND id <> ? AND consumed_at IS NULL",
      [row.user_id, row.id]
    );
    return true;
  });
}
