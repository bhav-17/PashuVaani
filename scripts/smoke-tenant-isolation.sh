#!/usr/bin/env bash
set -euo pipefail

BASE_URL="${BASE_URL:-http://127.0.0.1:3000}"
RUN_SUFFIX="${GITHUB_RUN_ID:-$(date +%s)}-$$"
COOKIE_ONE="$(mktemp)"
COOKIE_TWO="$(mktemp)"
RESPONSE_ONE="$(mktemp)"
RESPONSE_TWO="$(mktemp)"
ANIMAL_RESPONSE="$(mktemp)"
trap 'rm -f "$COOKIE_ONE" "$COOKIE_TWO" "$RESPONSE_ONE" "$RESPONSE_TWO" "$ANIMAL_RESPONSE"' EXIT

EMAIL_ONE="farmer-one-${RUN_SUFFIX}@example.test"
EMAIL_TWO="farmer-two-${RUN_SUFFIX}@example.test"
PASSWORD="Farm-Testing-Passphrase-2026!"

curl --fail --silent --show-error \
  -X POST "$BASE_URL/api/auth/register" \
  -H "Content-Type: application/json" \
  -c "$COOKIE_ONE" \
  --data "{\"name\":\"Farmer One\",\"email\":\"$EMAIL_ONE\",\"password\":\"$PASSWORD\",\"farmName\":\"First Test Farm\",\"location\":\"Test Village One\"}" \
  > "$RESPONSE_ONE"

FARM_ONE_ID="$(RESPONSE_FILE="$RESPONSE_ONE" node -e 'const fs=require("node:fs"); process.stdout.write(JSON.parse(fs.readFileSync(process.env.RESPONSE_FILE,"utf8")).farm.id)')"

curl --fail --silent --show-error \
  -X POST "$BASE_URL/api/auth/register" \
  -H "Content-Type: application/json" \
  -c "$COOKIE_TWO" \
  --data "{\"name\":\"Farmer Two\",\"email\":\"$EMAIL_TWO\",\"password\":\"$PASSWORD\",\"farmName\":\"Second Test Farm\",\"location\":\"Test Village Two\"}" \
  > "$RESPONSE_TWO"

curl --fail --silent --show-error \
  -X POST "$BASE_URL/api/animals" \
  -H "Content-Type: application/json" \
  -b "$COOKIE_ONE" \
  --data '{"name":"Farm One Cow","tagNumber":"TEST-ONE-001","species":"Cow","breed":"Gir","gender":"Female"}' \
  > "$ANIMAL_RESPONSE"

ANIMAL_ID="$(RESPONSE_FILE="$ANIMAL_RESPONSE" node -e 'const fs=require("node:fs"); process.stdout.write(String(JSON.parse(fs.readFileSync(process.env.RESPONSE_FILE,"utf8")).animal.id))')"

curl --fail --silent --show-error -b "$COOKIE_ONE" "$BASE_URL/api/animals" > "$RESPONSE_ONE"
RESPONSE_FILE="$RESPONSE_ONE" ANIMAL_ID="$ANIMAL_ID" node -e '
  const fs = require("node:fs");
  const data = JSON.parse(fs.readFileSync(process.env.RESPONSE_FILE, "utf8"));
  if (!data.animals.some((animal) => String(animal.id) === process.env.ANIMAL_ID)) process.exit(1);
'

curl --fail --silent --show-error -b "$COOKIE_TWO" "$BASE_URL/api/animals" > "$RESPONSE_TWO"
RESPONSE_FILE="$RESPONSE_TWO" node -e '
  const fs = require("node:fs");
  const data = JSON.parse(fs.readFileSync(process.env.RESPONSE_FILE, "utf8"));
  if (!Array.isArray(data.animals) || data.animals.length !== 0) process.exit(1);
'

UNAUTH_STATUS="$(curl --silent --output /dev/null --write-out '%{http_code}' "$BASE_URL/api/animals")"
test "$UNAUTH_STATUS" = "401"

CROSS_FARM_STATUS="$(curl --silent --output /dev/null --write-out '%{http_code}' -b "$COOKIE_TWO" "$BASE_URL/api/animals/$ANIMAL_ID")"
test "$CROSS_FARM_STATUS" = "404"

SWITCH_STATUS="$(curl --silent --output /dev/null --write-out '%{http_code}' \
  -X POST "$BASE_URL/api/auth/farms/active" \
  -H "Content-Type: application/json" \
  -b "$COOKIE_TWO" \
  --data "{\"farmId\":\"$FARM_ONE_ID\"}")"
test "$SWITCH_STATUS" = "403"

MILK_STATUS="$(curl --silent --output /dev/null --write-out '%{http_code}' \
  -X POST "$BASE_URL/api/milk" \
  -H "Content-Type: application/json" \
  -b "$COOKIE_TWO" \
  --data "{\"animalId\":$ANIMAL_ID,\"recordDate\":\"2026-12-05\",\"quantityLitres\":8}")"
test "$MILK_STATUS" = "404"

printf 'Tenant isolation smoke tests passed: unauthenticated=401, cross-farm animal=404, cross-farm switch=403, cross-farm milk write=404.\n'
