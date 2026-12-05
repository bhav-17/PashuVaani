#!/usr/bin/env bash
set -euo pipefail

BASE_URL="${BASE_URL:-http://127.0.0.1:3000}"
RUN_SUFFIX="${GITHUB_RUN_ID:-$(date +%s)}-$$"
RESPONSE_ONE="$(mktemp)"
RESPONSE_TWO="$(mktemp)"
ANIMAL_RESPONSE="$(mktemp)"
trap 'rm -f "$RESPONSE_ONE" "$RESPONSE_TWO" "$ANIMAL_RESPONSE"' EXIT

# Seed verified test identities and opaque sessions directly in the ephemeral CI
# database. Registration is intentionally not used here: it requires a real
# transactional-email provider, which this no-secrets smoke test must not fake.
SESSIONS="$(docker compose exec -T pashuvaani node --input-type=module <<'NODE'
import { DatabaseSync } from "node:sqlite";
import { createHash, randomBytes, randomUUID } from "node:crypto";

const db = new DatabaseSync("/app/data/pashuvaani.db");
const farmers = ["one", "two"].map((suffix) => ({
  id: randomUUID(),
  farmId: randomUUID(),
  token: randomBytes(32).toString("base64url"),
  name: `Smoke Farmer ${suffix}`,
  email: `smoke-${suffix}-${process.env.GITHUB_RUN_ID ?? Date.now()}@example.test`,
  farmName: `Smoke Farm ${suffix}`,
}));
const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();

db.exec("BEGIN IMMEDIATE");
try {
  for (const farmer of farmers) {
    db.prepare("INSERT INTO users (id, name, email, email_verified) VALUES (?, ?, ?, 1)")
      .run(farmer.id, farmer.name, farmer.email);
    db.prepare("INSERT INTO farms (id, name, location) VALUES (?, ?, ?)")
      .run(farmer.farmId, farmer.farmName, "CI test location");
    db.prepare("INSERT INTO farm_profiles (farm_id, farmer_name) VALUES (?, ?)")
      .run(farmer.farmId, farmer.name);
    db.prepare("INSERT INTO farm_members (farm_id, user_id, role) VALUES (?, ?, 'owner')")
      .run(farmer.farmId, farmer.id);
    db.prepare("INSERT INTO user_sessions (id, user_id, token_hash, expires_at, active_farm_id) VALUES (?, ?, ?, ?, ?)")
      .run(randomUUID(), farmer.id, createHash("sha256").update(farmer.token).digest("hex"), expiresAt, farmer.farmId);
  }
  db.exec("COMMIT");
} catch (error) {
  db.exec("ROLLBACK");
  throw error;
}
console.log(JSON.stringify(farmers.map(({ token, farmId }) => ({ token, farmId }))));
db.close();
NODE
)"
TOKEN_ONE="$(printf '%s' "$SESSIONS" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>process.stdout.write(JSON.parse(s)[0].token))')"
TOKEN_TWO="$(printf '%s' "$SESSIONS" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>process.stdout.write(JSON.parse(s)[1].token))')"
FARM_ONE_ID="$(printf '%s' "$SESSIONS" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>process.stdout.write(JSON.parse(s)[0].farmId))')"

curl --fail --silent --show-error \
  -X POST "$BASE_URL/api/animals" \
  -H "Content-Type: application/json" \
  -H "Cookie: pashuvaani_session=$TOKEN_ONE" \
  --data '{"name":"Farm One Cow","tagNumber":"TEST-ONE-001","species":"Cow","breed":"Gir","gender":"Female"}' \
  > "$ANIMAL_RESPONSE"

ANIMAL_ID="$(RESPONSE_FILE="$ANIMAL_RESPONSE" node -e 'const fs=require("node:fs"); process.stdout.write(String(JSON.parse(fs.readFileSync(process.env.RESPONSE_FILE,"utf8")).animal.id))')"

curl --fail --silent --show-error -H "Cookie: pashuvaani_session=$TOKEN_ONE" "$BASE_URL/api/animals" > "$RESPONSE_ONE"
RESPONSE_FILE="$RESPONSE_ONE" ANIMAL_ID="$ANIMAL_ID" node -e '
  const fs = require("node:fs");
  const data = JSON.parse(fs.readFileSync(process.env.RESPONSE_FILE, "utf8"));
  if (!data.animals.some((animal) => String(animal.id) === process.env.ANIMAL_ID)) process.exit(1);
'

curl --fail --silent --show-error -H "Cookie: pashuvaani_session=$TOKEN_TWO" "$BASE_URL/api/animals" > "$RESPONSE_TWO"
RESPONSE_FILE="$RESPONSE_TWO" node -e '
  const fs = require("node:fs");
  const data = JSON.parse(fs.readFileSync(process.env.RESPONSE_FILE, "utf8"));
  if (!Array.isArray(data.animals) || data.animals.length !== 0) process.exit(1);
'

UNAUTH_STATUS="$(curl --silent --output /dev/null --write-out '%{http_code}' "$BASE_URL/api/animals")"
test "$UNAUTH_STATUS" = "401"

CROSS_FARM_STATUS="$(curl --silent --output /dev/null --write-out '%{http_code}' -H "Cookie: pashuvaani_session=$TOKEN_TWO" "$BASE_URL/api/animals/$ANIMAL_ID")"
test "$CROSS_FARM_STATUS" = "404"

SWITCH_STATUS="$(curl --silent --output /dev/null --write-out '%{http_code}' \
  -X POST "$BASE_URL/api/auth/farms/active" \
  -H "Content-Type: application/json" \
  -H "Cookie: pashuvaani_session=$TOKEN_TWO" \
  --data "{\"farmId\":\"$FARM_ONE_ID\"}")"
test "$SWITCH_STATUS" = "403"

MILK_STATUS="$(curl --silent --output /dev/null --write-out '%{http_code}' \
  -X POST "$BASE_URL/api/milk" \
  -H "Content-Type: application/json" \
  -H "Cookie: pashuvaani_session=$TOKEN_TWO" \
  --data "{\"animalId\":$ANIMAL_ID,\"recordDate\":\"2026-12-05\",\"quantityLitres\":8}")"
test "$MILK_STATUS" = "404"

printf 'Tenant isolation smoke tests passed: unauthenticated=401, cross-farm animal=404, cross-farm switch=403, cross-farm milk write=404.\n'
