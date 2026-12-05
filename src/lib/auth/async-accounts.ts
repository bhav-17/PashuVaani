import { randomUUID } from "node:crypto";
import { getAppDatabase, type AsyncDatabase } from "../db/async-database.ts";

export interface NewAccountInput {
  name: string;
  email: string;
  passwordHash: string;
  farmName: string;
  location: string;
}

export interface CreatedAccount {
  user: { id: string; name: string; email: string };
  farm: { id: string; name: string; location: string };
}

export interface LoginUser {
  id: string;
  name: string;
  email: string;
  passwordHash: string | null;
  emailVerified: boolean;
}

export interface UserFarmMembership {
  id: string;
  name: string;
  location: string;
  role: "owner" | "manager" | "worker" | "vet";
}

export async function createAccountAsync(
  input: NewAccountInput,
  database: AsyncDatabase = getAppDatabase()
): Promise<CreatedAccount | null> {
  return database.transaction(async (transaction) => {
    const existing = await transaction.queryOne<{ id: string }>(
      "SELECT id FROM users WHERE email = ? COLLATE NOCASE LIMIT 1",
      [input.email]
    );
    if (existing) return null;

    const userCount = await transaction.queryOne<{ count: number | bigint }>(
      "SELECT COUNT(*) AS count FROM users"
    );
    const legacyFarm = await transaction.queryOne<{ id: string }>(
      "SELECT id FROM farms WHERE id = ? LIMIT 1",
      ["legacy-farm"]
    );
    const claimLegacyFarm = Number(userCount?.count ?? 0) === 0 && Boolean(legacyFarm);
    const userId = randomUUID();
    const farmId = claimLegacyFarm ? "legacy-farm" : randomUUID();

    await transaction.execute(
      "INSERT INTO users (id, name, email, password_hash) VALUES (?, ?, ?, ?)",
      [userId, input.name, input.email, input.passwordHash]
    );

    if (claimLegacyFarm) {
      const farm = await transaction.execute(
        "UPDATE farms SET name = ?, location = ?, updated_at = datetime('now') WHERE id = ?",
        [input.farmName, input.location, farmId]
      );
      if (farm.rowsAffected !== 1) {
        throw new Error("Legacy farm could not be claimed during account creation.");
      }
      const profile = await transaction.execute(
        "UPDATE farm_profiles SET farmer_name = ?, updated_at = datetime('now') WHERE farm_id = ?",
        [input.name, farmId]
      );
      if (profile.rowsAffected !== 1) {
        throw new Error("Legacy farm profile is missing; account creation was rolled back.");
      }
    } else {
      await transaction.execute(
        "INSERT INTO farms (id, name, location) VALUES (?, ?, ?)",
        [farmId, input.farmName, input.location]
      );
      await transaction.execute(
        "INSERT INTO farm_profiles (farm_id, farmer_name) VALUES (?, ?)",
        [farmId, input.name]
      );
    }

    await transaction.execute(
      "INSERT INTO farm_members (farm_id, user_id, role) VALUES (?, ?, 'owner')",
      [farmId, userId]
    );

    return {
      user: { id: userId, name: input.name, email: input.email },
      farm: { id: farmId, name: input.farmName, location: input.location },
    };
  });
}

export async function findUserForLoginAsync(
  email: string,
  database: AsyncDatabase = getAppDatabase()
): Promise<LoginUser | null> {
  const row = await database.queryOne<{
    id: string;
    name: string;
    email: string;
    password_hash: string | null;
    email_verified: number;
  }>(
    "SELECT id, name, email, password_hash, email_verified FROM users WHERE email = ? COLLATE NOCASE LIMIT 1",
    [email]
  );
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    passwordHash: row.password_hash,
    emailVerified: Boolean(row.email_verified),
  };
}

export async function listUserFarmsAsync(
  userId: string,
  database: AsyncDatabase = getAppDatabase()
): Promise<UserFarmMembership[]> {
  return database.queryAll<UserFarmMembership>(
    `SELECT f.id, f.name, f.location, fm.role
     FROM farm_members fm
     JOIN farms f ON f.id = fm.farm_id
     WHERE fm.user_id = ?
     ORDER BY f.created_at ASC, f.name COLLATE NOCASE ASC`,
    [userId]
  );
}
