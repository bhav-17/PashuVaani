import { randomUUID } from "node:crypto";
import { getDb, LEGACY_FARM_ID } from "@/lib/db";
import { getAppDatabase } from "@/lib/db/async-database";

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
  let farmId: string = randomUUID();

  db.exec("BEGIN IMMEDIATE");
  try {
    const userCount = db.prepare("SELECT COUNT(*) AS count FROM users").get() as {
      count: number;
    };
    const legacyFarm = db
      .prepare("SELECT id FROM farms WHERE id = ?")
      .get(LEGACY_FARM_ID);
    const claimLegacyFarm = userCount.count === 0 && Boolean(legacyFarm);

    if (claimLegacyFarm) farmId = LEGACY_FARM_ID;

    db.prepare(
      `INSERT INTO users (id, name, email, password_hash)
       VALUES (?, ?, ?, ?)`
    ).run(userId, input.name, input.email, input.passwordHash);

    if (claimLegacyFarm) {
      db.prepare(
        "UPDATE farms SET name = ?, location = ?, updated_at = datetime('now') WHERE id = ?"
      ).run(input.farmName, input.location, farmId);
      db.prepare(
        "UPDATE farm_profiles SET farmer_name = ?, updated_at = datetime('now') WHERE farm_id = ?"
      ).run(input.name, farmId);
    } else {
      db.prepare(
        "INSERT INTO farms (id, name, location) VALUES (?, ?, ?)"
      ).run(farmId, input.farmName, input.location);
      db.prepare(
        "INSERT INTO farm_profiles (farm_id, farmer_name) VALUES (?, ?)"
      ).run(farmId, input.name);
    }

    db.prepare(
      "INSERT INTO farm_members (farm_id, user_id, role) VALUES (?, ?, 'owner')"
    ).run(farmId, userId);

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


export async function createAccountAsync(
  input: NewAccountInput
): Promise<CreatedAccount | null> {
  const userId = randomUUID();
  return getAppDatabase().transaction(async (transaction) => {
    const existing = await transaction.queryOne<{ id: string }>(
      "SELECT id FROM users WHERE email = ? COLLATE NOCASE LIMIT 1",
      [input.email]
    );
    if (existing) return null;

    const count = await transaction.queryOne<{ count: number }>(
      "SELECT COUNT(*) AS count FROM users"
    );
    const legacyFarm = await transaction.queryOne<{ id: string }>(
      "SELECT id FROM farms WHERE id = ?",
      [LEGACY_FARM_ID]
    );
    const claimLegacyFarm = Number(count?.count ?? 0) === 0 && Boolean(legacyFarm);
    const farmId = claimLegacyFarm ? LEGACY_FARM_ID : randomUUID();

    await transaction.execute(
      "INSERT INTO users (id, name, email, password_hash) VALUES (?, ?, ?, ?)",
      [userId, input.name, input.email, input.passwordHash]
    );

    if (claimLegacyFarm) {
      await transaction.execute(
        "UPDATE farms SET name = ?, location = ?, updated_at = datetime('now') WHERE id = ?",
        [input.farmName, input.location, farmId]
      );
      await transaction.execute(
        "UPDATE farm_profiles SET farmer_name = ?, updated_at = datetime('now') WHERE farm_id = ?",
        [input.name, farmId]
      );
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

export async function findUserForLoginAsync(email: string): Promise<LoginUser | null> {
  const row = await getAppDatabase().queryOne<{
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
  userId: string
): Promise<UserFarmMembership[]> {
  return getAppDatabase().queryAll<UserFarmMembership>(
    `SELECT f.id, f.name, f.location, fm.role
     FROM farm_members fm
     JOIN farms f ON f.id = fm.farm_id
     WHERE fm.user_id = ?
     ORDER BY f.created_at ASC, f.name COLLATE NOCASE ASC`,
    [userId]
  );
}
