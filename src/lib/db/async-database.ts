import { getDb, type SqliteConnection } from "./db.ts";
import { getDatabaseConfig } from "./config.ts";
import { getTursoClient } from "./turso-client.ts";
import type { TursoHttpClient, TursoQueryResult, TursoValue } from "./turso-http.ts";

export type DatabaseValue = TursoValue;

export interface DatabaseWriteResult {
  rowsAffected: number;
  lastInsertRowid: number | bigint | null;
}

export interface AsyncDatabase {
  queryAll<Row extends Record<string, unknown> = Record<string, unknown>>(
    sql: string,
    args?: DatabaseValue[]
  ): Promise<Row[]>;
  queryOne<Row extends Record<string, unknown> = Record<string, unknown>>(
    sql: string,
    args?: DatabaseValue[]
  ): Promise<Row | undefined>;
  execute(sql: string, args?: DatabaseValue[]): Promise<DatabaseWriteResult>;
  transaction<T>(work: (transaction: AsyncDatabase) => Promise<T>): Promise<T>;
}

const sqliteLockTails = new WeakMap<object, Promise<void>>();

async function withSqliteLock<T>(
  connection: SqliteConnection,
  work: () => Promise<T>
): Promise<T> {
  const previous = sqliteLockTails.get(connection as object) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => { release = resolve; });
  sqliteLockTails.set(connection as object, current);
  await previous;
  try {
    return await work();
  } finally {
    release();
  }
}

function createUnlockedSqliteDatabase(connection: SqliteConnection): AsyncDatabase {
  return {
    async queryAll<Row extends Record<string, unknown>>(sql: string, args: DatabaseValue[] = []) {
      return connection.prepare(sql).all(...args) as Row[];
    },
    async queryOne<Row extends Record<string, unknown>>(sql: string, args: DatabaseValue[] = []) {
      return connection.prepare(sql).get(...args) as Row | undefined;
    },
    async execute(sql: string, args: DatabaseValue[] = []) {
      const result = connection.prepare(sql).run(...args);
      return {
        rowsAffected: Number(result.changes),
        lastInsertRowid: result.lastInsertRowid,
      };
    },
    async transaction<T>(work: (transaction: AsyncDatabase) => Promise<T>): Promise<T> {
      throw new Error("Nested SQLite transactions are not supported.");
    },
  };
}

export function createSqliteDatabase(connection: SqliteConnection): AsyncDatabase {
  return {
    async queryAll<Row extends Record<string, unknown>>(sql: string, args: DatabaseValue[] = []) {
      return withSqliteLock(connection, () =>
        Promise.resolve(connection.prepare(sql).all(...args) as Row[])
      );
    },
    async queryOne<Row extends Record<string, unknown>>(sql: string, args: DatabaseValue[] = []) {
      return withSqliteLock(connection, () =>
        Promise.resolve(connection.prepare(sql).get(...args) as Row | undefined)
      );
    },
    async execute(sql: string, args: DatabaseValue[] = []) {
      return withSqliteLock(connection, () => {
        const result = connection.prepare(sql).run(...args);
        return Promise.resolve({
          rowsAffected: Number(result.changes),
          lastInsertRowid: result.lastInsertRowid,
        });
      });
    },
    async transaction<T>(work: (transaction: AsyncDatabase) => Promise<T>): Promise<T> {
      return withSqliteLock(connection, async () => {
        connection.exec("BEGIN IMMEDIATE");
        try {
          const result = await work(createUnlockedSqliteDatabase(connection));
          connection.exec("COMMIT");
          return result;
        } catch (error) {
          connection.exec("ROLLBACK");
          throw error;
        }
      });
    },
  };
}

interface TursoExecutor {
  execute<Row extends Record<string, unknown> = Record<string, unknown>>(
    sql: string,
    args?: TursoValue[]
  ): Promise<TursoQueryResult<Row>>;
}

function createTursoAdapter(
  executor: TursoExecutor,
  transactionRunner?: <T>(work: (transaction: TursoExecutor) => Promise<T>) => Promise<T>
): AsyncDatabase {
  return {
    async queryAll<Row extends Record<string, unknown>>(sql: string, args: DatabaseValue[] = []) {
      return (await executor.execute<Row>(sql, args)).rows;
    },
    async queryOne<Row extends Record<string, unknown>>(sql: string, args: DatabaseValue[] = []) {
      return (await executor.execute<Row>(sql, args)).rows[0];
    },
    async execute(sql: string, args: DatabaseValue[] = []) {
      const result = await executor.execute(sql, args);
      return {
        rowsAffected: result.rowsAffected,
        lastInsertRowid: result.lastInsertRowid,
      };
    },
    async transaction<T>(work: (transaction: AsyncDatabase) => Promise<T>): Promise<T> {
      if (!transactionRunner) {
        throw new Error("Nested Turso transactions are not supported.");
      }
      return transactionRunner((transaction) =>
        work(createTursoAdapter(transaction))
      );
    },
  };
}

export function createTursoDatabase(client: TursoHttpClient): AsyncDatabase {
  return createTursoAdapter(client, (work) => client.transaction(work));
}

let sqliteDatabase: AsyncDatabase | null = null;
let tursoDatabase: AsyncDatabase | null = null;

export function getAppDatabase(): AsyncDatabase {
  const config = getDatabaseConfig();
  if (config.provider === "turso") {
    tursoDatabase ??= createTursoDatabase(getTursoClient());
    return tursoDatabase;
  }
  sqliteDatabase ??= createSqliteDatabase(getDb());
  return sqliteDatabase;
}
