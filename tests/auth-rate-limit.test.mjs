import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";

const db = new DatabaseSync(":memory:");
db.exec(`
  CREATE TABLE auth_rate_limits (
    key_hash TEXT PRIMARY KEY,
    window_started_at INTEGER NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    blocked_until INTEGER,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);

const {
  clearAuthRateLimit,
  consumeAuthRateLimit,
  getAuthRateLimitKey,
  rateLimitResponse,
} = await import("../src/lib/auth/rate-limit.ts");

test("limits repeated attempts and unlocks after the window", () => {
  const key = "login:127.0.0.1:farmer@example.com";
  const start = 10_000;

  assert.equal(consumeAuthRateLimit(key, 3, 60_000, db, start).allowed, true);
  assert.equal(consumeAuthRateLimit(key, 3, 60_000, db, start + 1).allowed, true);

  const blocked = consumeAuthRateLimit(key, 3, 60_000, db, start + 2);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.retryAfterSeconds, 60);

  assert.equal(consumeAuthRateLimit(key, 3, 60_000, db, start + 30_000).allowed, false);
  assert.equal(consumeAuthRateLimit(key, 3, 60_000, db, start + 60_003).allowed, true);
});

test("stores only a hash of the rate-limit key", () => {
  const key = "register:203.0.113.5:";
  consumeAuthRateLimit(key, 5, 60_000, db, 20_000);

  const stored = db.prepare("SELECT key_hash FROM auth_rate_limits").all();
  assert.equal(stored.some((row) => row.key_hash === key), false);
  assert.ok(stored.every((row) => /^[a-f0-9]{64}$/.test(row.key_hash)));
});

test("derives a request key from the platform client IP and normalized identifier", () => {
  const request = new Request("https://pashuvaani.example/api/auth/login", {
    headers: {
      "x-nf-client-connection-ip": "203.0.113.9",
      "x-forwarded-for": "198.51.100.1",
    },
  });

  assert.equal(
    getAuthRateLimitKey(request, "login", " Farmer@Example.COM "),
    "login:203.0.113.9:farmer@example.com"
  );
});

test("clears a successful login key and returns a retry header for blocked clients", () => {
  const key = "login:127.0.0.2:user@example.com";
  consumeAuthRateLimit(key, 1, 60_000, db, 30_000);
  clearAuthRateLimit(db, key);
  const keyHash = createHash("sha256").update(key).digest("hex");
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM auth_rate_limits WHERE key_hash = ?").get(keyHash).count, 0);

  const response = rateLimitResponse(42);
  assert.equal(response.status, 429);
  assert.equal(response.headers.get("Retry-After"), "42");
});

test.after(() => db.close());
