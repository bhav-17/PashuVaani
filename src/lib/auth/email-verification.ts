import { createHash, randomBytes, randomUUID } from "node:crypto";
import { getDb } from "../db.ts";

export const EMAIL_VERIFICATION_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function createEmailVerificationToken(
  userId: string,
  now = Date.now()
): { token: string; expiresAt: string } {
  const db = getDb();
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(now + EMAIL_VERIFICATION_TOKEN_TTL_MS).toISOString();

  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare(
      "DELETE FROM email_verification_tokens WHERE user_id = ? AND consumed_at IS NULL"
    ).run(userId);
    db.prepare(
      `INSERT INTO email_verification_tokens (id, user_id, token_hash, expires_at)
       VALUES (?, ?, ?, ?)`
    ).run(randomUUID(), userId, hashToken(token), expiresAt);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }

  return { token, expiresAt };
}

export function consumeEmailVerificationToken(
  token: string,
  now = Date.now()
): boolean {
  if (!token || token.length > 256) return false;

  const db = getDb();
  db.exec("BEGIN IMMEDIATE");
  try {
    const row = db.prepare(
      `SELECT id, user_id, expires_at, consumed_at
       FROM email_verification_tokens
       WHERE token_hash = ?
       LIMIT 1`
    ).get(hashToken(token)) as
      | { id: string; user_id: string; expires_at: string; consumed_at: string | null }
      | undefined;

    if (!row || row.consumed_at || Date.parse(row.expires_at) <= now) {
      db.exec("COMMIT");
      return false;
    }

    db.prepare(
      "UPDATE users SET email_verified = 1, updated_at = datetime('now') WHERE id = ?"
    ).run(row.user_id);
    const result = db.prepare(
      `UPDATE email_verification_tokens
       SET consumed_at = ?
       WHERE id = ? AND consumed_at IS NULL AND expires_at > ?`
    ).run(new Date(now).toISOString(), row.id, new Date(now).toISOString());

    if (result.changes !== 1) {
      db.exec("ROLLBACK");
      return false;
    }

    db.exec("COMMIT");
    return true;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
import { getAppDatabase } from "@/lib/db/async-database";

export async function createEmailVerificationTokenAsync(
  userId: string,
  now = Date.now()
): Promise<{ token: string; expiresAt: string }> {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(now + EMAIL_VERIFICATION_TOKEN_TTL_MS).toISOString();
  await getAppDatabase().transaction(async (transaction) => {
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
  now = Date.now()
): Promise<boolean> {
  if (!token || token.length > 256) return false;
  return getAppDatabase().transaction(async (transaction) => {
    const row = await transaction.queryOne<{
      id: string;
      user_id: string;
      expires_at: string;
      consumed_at: string | null;
    }>(
      `SELECT id, user_id, expires_at, consumed_at
       FROM email_verification_tokens WHERE token_hash = ? LIMIT 1`,
      [hashToken(token)]
    );
    if (!row || row.consumed_at || Date.parse(row.expires_at) <= now) return false;

    const user = await transaction.execute(
      "UPDATE users SET email_verified = 1, updated_at = datetime('now') WHERE id = ?",
      [row.user_id]
    );
    if (user.rowsAffected !== 1) return false;

    const consumed = await transaction.execute(
      `UPDATE email_verification_tokens
       SET consumed_at = ?
       WHERE id = ? AND consumed_at IS NULL AND expires_at > ?`,
      [new Date(now).toISOString(), row.id, new Date(now).toISOString()]
    );
    return consumed.rowsAffected === 1;
  });
}
