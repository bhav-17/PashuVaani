import { createHash, randomBytes, randomUUID } from "node:crypto";
import { getAppDatabase, type AsyncDatabase } from "@/lib/db/async-database";

export const EMAIL_VERIFICATION_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function createEmailVerificationTokenAsync(
  userId: string,
  now = Date.now(),
  database: AsyncDatabase = getAppDatabase()
): Promise<{ token: string; expiresAt: string }> {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(now + EMAIL_VERIFICATION_TOKEN_TTL_MS).toISOString();

  await database.transaction(async (transaction) => {
    const user = await transaction.queryOne<{ id: string }>(
      "SELECT id FROM users WHERE id = ? LIMIT 1",
      [userId]
    );
    if (!user) throw new Error("Cannot issue an email verification token for an unknown user.");

    await transaction.execute(
      "DELETE FROM email_verification_tokens WHERE user_id = ? AND consumed_at IS NULL",
      [userId]
    );
    await transaction.execute(
      `INSERT INTO email_verification_tokens (id, user_id, token_hash, expires_at)
       VALUES (?, ?, ?, ?)`,
      [randomUUID(), userId, hashToken(token), expiresAt]
    );
  });

  return { token, expiresAt };
}

export async function consumeEmailVerificationTokenAsync(
  token: string,
  now = Date.now(),
  database: AsyncDatabase = getAppDatabase()
): Promise<boolean> {
  if (!token || token.length > 256) return false;
  const nowIso = new Date(now).toISOString();

  return database.transaction(async (transaction) => {
    const row = await transaction.queryOne<{
      id: string;
      user_id: string;
      expires_at: string;
      consumed_at: string | null;
    }>(
      `SELECT id, user_id, expires_at, consumed_at
       FROM email_verification_tokens
       WHERE token_hash = ?
       LIMIT 1`,
      [hashToken(token)]
    );
    if (!row || row.consumed_at || Date.parse(row.expires_at) <= now) return false;

    const consumed = await transaction.execute(
      `UPDATE email_verification_tokens
       SET consumed_at = ?
       WHERE id = ? AND consumed_at IS NULL AND expires_at > ?`,
      [nowIso, row.id, nowIso]
    );
    if (consumed.rowsAffected !== 1) return false;

    const verified = await transaction.execute(
      "UPDATE users SET email_verified = 1, updated_at = datetime('now') WHERE id = ?",
      [row.user_id]
    );
    if (verified.rowsAffected !== 1) {
      throw new Error("Email verification token references a missing user.");
    }
    return true;
  });
}
