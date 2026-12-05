import { randomUUID } from "node:crypto";
import { getDb } from "@/lib/db";

export interface NewAccountInput {
  name: string;
  email: string;
  passwordHash: string;
  farmName: string;
  location: string;
}

export interface CreatedAccount {
  user: {
    id: string;
    name: string;
    email: string;
  };
  farm: {
    id: string;
    name: string;
    location: string;
  };
}

export function createAccount(input: NewAccountInput): CreatedAccount | null {
  const db = getDb();
  const existing = db
    .prepare("SELECT id FROM users WHERE email = ? COLLATE NOCASE")
    .get(input.email);

  if (existing) return null;

  const userId = randomUUID();
  const farmId = randomUUID();

  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare(
      `INSERT INTO users (id, name, email, password_hash)
       VALUES (?, ?, ?, ?)`
    ).run(userId, input.name, input.email, input.passwordHash);

    db.prepare(
      "INSERT INTO farms (id, name, location) VALUES (?, ?, ?)"
    ).run(farmId, input.farmName, input.location);

    db.prepare(
      "INSERT INTO farm_members (farm_id, user_id, role) VALUES (?, ?, 'owner')"
    ).run(farmId, userId);

    db.prepare(
      "INSERT INTO farm_profiles (farm_id, farmer_name) VALUES (?, ?)"
    ).run(farmId, input.name);

    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }

  return {
    user: { id: userId, name: input.name, email: input.email },
    farm: { id: farmId, name: input.farmName, location: input.location },
  };
}

export interface LoginUser {
  id: string;
  name: string;
  email: string;
  passwordHash: string | null;
  emailVerified: boolean;
}

export function findUserForLogin(email: string): LoginUser | null {
  const row = getDb()
    .prepare(
      "SELECT id, name, email, password_hash, email_verified FROM users WHERE email = ? COLLATE NOCASE LIMIT 1"
    )
    .get(email) as
    | {
        id: string;
        name: string;
        email: string;
        password_hash: string | null;
        email_verified: number;
      }
    | undefined;

  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    passwordHash: row.password_hash,
    emailVerified: Boolean(row.email_verified),
  };
}

export interface UserFarmMembership {
  id: string;
  name: string;
  location: string;
  role: "owner" | "manager" | "worker" | "vet";
}

export function listUserFarms(userId: string): UserFarmMembership[] {
  return getDb()
    .prepare(
      `SELECT f.id, f.name, f.location, fm.role
       FROM farm_members fm
       JOIN farms f ON f.id = fm.farm_id
       WHERE fm.user_id = ?
       ORDER BY f.created_at ASC, f.name COLLATE NOCASE ASC`
    )
    .all(userId) as UserFarmMembership[];
}
