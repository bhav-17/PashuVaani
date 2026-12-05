import { createHash } from "node:crypto";
import { getAppDatabase } from "@/lib/db/async-database";
import type { SqliteConnection } from "@/lib/db";

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

export function getAuthRateLimitKey(
  request: Request,
  scope: string,
  identifier = ""
): string {
  const ip =
    request.headers.get("x-nf-client-connection-ip") ??
    request.headers.get("x-real-ip") ??
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "unknown";
  return `${scope}:${ip}:${identifier.trim().toLowerCase()}`;
}

export function consumeAuthRateLimit(
  key: string,
  maxAttempts: number,
  windowMs: number,
  db: SqliteConnection,
  now = Date.now()
): RateLimitResult {
  const keyHash = createHash("sha256").update(key).digest("hex");

  db.exec("BEGIN IMMEDIATE");
  try {
    const row = db
      .prepare(
        "SELECT window_started_at, attempts, blocked_until FROM auth_rate_limits WHERE key_hash = ?"
      )
      .get(keyHash) as
      | {
          window_started_at: number;
          attempts: number;
          blocked_until: number | null;
        }
      | undefined;

    if (row?.blocked_until && row.blocked_until > now) {
      db.exec("COMMIT");
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((row.blocked_until - now) / 1000)),
      };
    }

    if (!row || now - row.window_started_at >= windowMs) {
      db.prepare(
        `INSERT INTO auth_rate_limits (key_hash, window_started_at, attempts, blocked_until)
         VALUES (?, ?, 1, NULL)
         ON CONFLICT(key_hash) DO UPDATE SET
           window_started_at = excluded.window_started_at,
           attempts = 1,
           blocked_until = NULL,
           updated_at = datetime('now')`
      ).run(keyHash, now);
      db.exec("COMMIT");
      return { allowed: true, retryAfterSeconds: 0 };
    }

    const attempts = row.attempts + 1;
    const blockedUntil = attempts >= maxAttempts ? now + windowMs : null;
    db.prepare(
      `UPDATE auth_rate_limits
       SET attempts = ?, blocked_until = ?, updated_at = datetime('now')
       WHERE key_hash = ?`
    ).run(attempts, blockedUntil, keyHash);
    db.exec("COMMIT");

    return {
      allowed: blockedUntil === null,
      retryAfterSeconds: blockedUntil
        ? Math.max(1, Math.ceil(windowMs / 1000))
        : 0,
    };
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function clearAuthRateLimit(db: SqliteConnection, key: string): void {
  const keyHash = createHash("sha256").update(key).digest("hex");
  db.prepare("DELETE FROM auth_rate_limits WHERE key_hash = ?").run(keyHash);
}

export function rateLimitResponse(retryAfterSeconds: number): Response {
  return Response.json(
    { error: "Too many attempts. Please wait before trying again." },
    {
      status: 429,
      headers: { "Retry-After": String(retryAfterSeconds) },
    }
  );
}

export async function consumeAuthRateLimitAsync(
  key: string,
  maxAttempts: number,
  windowMs: number,
  now = Date.now()
): Promise<RateLimitResult> {
  const keyHash = createHash("sha256").update(key).digest("hex");
  return getAppDatabase().transaction(async (transaction) => {
    const row = await transaction.queryOne<{
      window_started_at: number;
      attempts: number;
      blocked_until: number | null;
    }>(
      "SELECT window_started_at, attempts, blocked_until FROM auth_rate_limits WHERE key_hash = ?",
      [keyHash]
    );

    if (row?.blocked_until && row.blocked_until > now) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((row.blocked_until - now) / 1000)),
      };
    }

    if (!row || now - row.window_started_at >= windowMs) {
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

    const attempts = row.attempts + 1;
    const blockedUntil = attempts >= maxAttempts ? now + windowMs : null;
    await transaction.execute(
      `UPDATE auth_rate_limits
       SET attempts = ?, blocked_until = ?, updated_at = datetime('now')
       WHERE key_hash = ?`,
      [attempts, blockedUntil, keyHash]
    );
    return {
      allowed: blockedUntil === null,
      retryAfterSeconds: blockedUntil
        ? Math.max(1, Math.ceil(windowMs / 1000))
        : 0,
    };
  });
}

export async function clearAuthRateLimitAsync(key: string): Promise<void> {
  const keyHash = createHash("sha256").update(key).digest("hex");
  await getAppDatabase().execute(
    "DELETE FROM auth_rate_limits WHERE key_hash = ?",
    [keyHash]
  );
}
