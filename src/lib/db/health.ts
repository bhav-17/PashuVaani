import type { AsyncDatabase } from "./async-database.ts";
import { getAppDatabase } from "./async-database.ts";
import type { DatabaseProvider } from "./config.ts";

export interface DatabaseHealth {
  status: "ok";
  database: DatabaseProvider;
  animalsCount: number;
}

export async function getDatabaseHealth(
  database: AsyncDatabase = getAppDatabase(),
  provider: DatabaseProvider = "sqlite"
): Promise<DatabaseHealth> {
  const row = await database.queryOne<{ count: number | bigint }>(
    "SELECT COUNT(*) AS count FROM animals"
  );
  const count = Number(row?.count ?? 0);
  if (!Number.isSafeInteger(count) || count < 0) {
    throw new Error("Database returned an invalid animals count.");
  }
  return { status: "ok", database: provider, animalsCount: count };
}
