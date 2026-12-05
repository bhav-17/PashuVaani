import assert from "node:assert/strict";
import test from "node:test";

const { hashPassword, verifyPassword } = await import("../src/lib/auth/password.ts");

test("hashes passwords with a unique salt", () => {
  const first = hashPassword("correct-horse-battery");
  const second = hashPassword("correct-horse-battery");

  assert.notEqual(first, second);
  assert.ok(first.startsWith("scrypt$"));
});

test("verifies the correct password and rejects an incorrect password", () => {
  const hash = hashPassword("correct-horse-battery");

  assert.equal(verifyPassword("correct-horse-battery", hash), true);
  assert.equal(verifyPassword("incorrect-password", hash), false);
});

test("rejects unsupported or malformed password hashes", () => {
  assert.equal(verifyPassword("anything", "plaintext"), false);
  assert.equal(verifyPassword("anything", "bcrypt$10$salt$hash"), false);
});

test("enforces password length limits when hashing", () => {
  assert.throws(() => hashPassword("short"), /12 and 128/);
  assert.throws(() => hashPassword("x".repeat(129)), /12 and 128/);
});
