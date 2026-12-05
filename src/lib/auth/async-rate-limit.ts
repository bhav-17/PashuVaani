import { createHash } from "node:crypto";
import { getAppDatabase, type AsyncDatabase } from "@/lib/db/async-database";

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

function hashKey(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

export async function consumeAuthRateLimitAsync(
  key: string,
  maxAttempts: number,
  windowMs: number,
  database: AsyncDatabase = getAppDatabase(),
  now = Date.now()
): Promise<RateLimitResult> {
  if (!key || !Number.isSafeInteger(maxAttempts) || maxAttempts < 1 ||
      !Number.isSafeInteger(windowMs) || windowMs < 1 ||
      !Number.isSafeInteger(now) || now < 0) {
    throw new TypeError("Rate limit key, attempt count, window, and timestamp must be valid.");
  }

  const keyHash = hashKey(key);
  return database.transaction(async (transaction) => {
    const row = await transaction.queryOne<{
      window_started_at: number;
      attempts: number;
      blocked_until: number | null;
    }>(
      "SELECT window_started_at, attempts, blocked_until FROM auth_rate_limits WHERE key_hash = ?",
      [keyHash]
    );

    if (row?.blocked_until !== null && row?.blocked_until !== undefined && Number(row.blocked_until) > now) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((Number(row.blocked_until) - now) / 1000)),
      };
    }

    if (!row || now - Number(row.window_started_at) >= windowMs) {
      await transaction.execute(
        `INSERT INTO auth_rate_limits (key_hash, window_started_at, attempts, blocked_until)
         VALUES (?, ?, 1, NULL)
         ON CONFLICT(key_hash) DO UPDATE SET
           window_started_at = excluded.window_started_at,
           attempts = 1,
           blocked_until = NULL,
           updated_at = datetime('now')`,
        [keyHash, now]
      );
      return { allowed: true, retryAfterSeconds: 0 };
    }

    const attempts = Number(row.attempts) + 1;
    const blockedUntil = attempts >= maxAttempts ? now + windowMs : null;
    await transaction.execute(
      `UPDATE auth_rate_limits
       SET attempts = ?, blocked_until = ?, updated_at = datetime('now')
       WHERE key_hash = ?`,
      [attempts, blockedUntil, keyHash]
    );

    return {
      allowed: blockedUntil === null,
      retryAfterSeconds: blockedUntil === null
        ? 0
        : Math.max(1, Math.ceil(windowMs / 1000)),
    };
  });
}

export async function clearAuthRateLimitAsync(
  key: string,
  database: AsyncDatabase = getAppDatabase()
): Promise<void> {
  await database.execute("DELETE FROM auth_rate_limits WHERE key_hash = ?", [hashKey(key)]);
}
