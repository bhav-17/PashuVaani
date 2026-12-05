import { Buffer } from "node:buffer";

export type TursoValue = string | number | bigint | boolean | null | Uint8Array;

export interface TursoConfig {
  url: string;
  authToken: string;
  requestTimeoutMs: number;
}

export interface TursoQueryResult<Row extends object = Record<string, unknown>> {
  rows: Row[];
  columns: string[];
  rowsAffected: number;
  lastInsertRowid: bigint | null;
}

type HranaValue =
  | { type: "null" }
  | { type: "integer"; value: string }
  | { type: "float"; value: number }
  | { type: "text"; value: string }
  | { type: "blob"; base64: string };

interface HranaColumn {
  name: string;
  decltype?: string | null;
}

interface HranaStmtResult {
  cols?: HranaColumn[];
  rows?: HranaValue[][];
  affected_row_count?: number;
  last_insert_rowid?: string | null;
}

interface HranaPipelineResponse {
  baton: string | null;
  base_url?: string | null;
  results: Array<
    | { type: "ok"; response: { type: "execute"; result: HranaStmtResult } }
    | { type: "ok"; response: { type: "close" | "batch" | "sequence" | "describe" | "store_sql" | "close_sql" } }
    | { type: "error"; error: { message?: string; code?: string } }
  >;
}

function toHranaValue(value: TursoValue): HranaValue {
  if (value === null) return { type: "null" };
  if (typeof value === "boolean") return { type: "integer", value: value ? "1" : "0" };
  if (typeof value === "bigint") return { type: "integer", value: value.toString() };
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new TypeError("SQL numeric values must be finite.");
    return Number.isInteger(value)
      ? { type: "integer", value: String(value) }
      : { type: "float", value };
  }
  if (typeof value === "string") return { type: "text", value };
  return { type: "blob", base64: Buffer.from(value).toString("base64") };
}

function fromHranaValue(value: HranaValue): unknown {
  switch (value.type) {
    case "null": return null;
    case "integer": {
      const parsed = BigInt(value.value);
      return parsed <= BigInt(Number.MAX_SAFE_INTEGER) && parsed >= BigInt(Number.MIN_SAFE_INTEGER)
        ? Number(parsed)
        : parsed;
    }
    case "float": return value.value;
    case "text": return value.value;
    case "blob": return new Uint8Array(Buffer.from(value.base64, "base64"));
  }
}

function normalizeBaseUrl(value: string): string {
  const trimmed = value.trim();
  if (trimmed.startsWith("libsql://")) return `https://${trimmed.slice("libsql://".length)}`;
  const parsed = new URL(trimmed);
  if (parsed.protocol !== "https:" && parsed.hostname !== "localhost" && parsed.hostname !== "127.0.0.1") {
    throw new Error("Turso database URL must use HTTPS.");
  }
  return parsed.toString().replace(/\/$/, "");
}

export function getTursoConfig(
  env: NodeJS.ProcessEnv = process.env
): TursoConfig | null {
  const rawUrl = env.TURSO_DATABASE_URL?.trim() ?? "";
  const authToken = env.TURSO_AUTH_TOKEN?.trim() ?? "";
  if (!rawUrl && !authToken) return null;
  if (!rawUrl || !authToken) {
    throw new Error("Set both TURSO_DATABASE_URL and TURSO_AUTH_TOKEN to enable Turso.");
  }
  return {
    url: normalizeBaseUrl(rawUrl),
    authToken,
    requestTimeoutMs: 10_000,
  };
}

export class TursoHttpError extends Error {
  readonly code?: string;

  constructor(message: string, code?: string) {
    super(message);
    this.name = "TursoHttpError";
    this.code = code;
  }
}

export class TursoHttpClient {
  private readonly config: TursoConfig;
  private readonly fetcher: typeof fetch;

  constructor(config: TursoConfig, fetcher: typeof fetch = fetch) {
    this.config = config;
    this.fetcher = fetcher;
  }

  private async pipeline(
    baton: string | null,
    requests: Array<Record<string, unknown>>,
    baseUrl = this.config.url
  ): Promise<{ response: HranaPipelineResponse; baseUrl: string }> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.config.requestTimeoutMs);
    try {
      const response = await this.fetcher(`${baseUrl}/v2/pipeline`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.config.authToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ baton, requests }),
        cache: "no-store",
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new TursoHttpError(`Turso request failed with HTTP ${response.status}.`);
      }
      const payload = (await response.json()) as HranaPipelineResponse;
      if (!Array.isArray(payload.results)) {
        throw new TursoHttpError("Turso returned an invalid pipeline response.");
      }
      return {
        response: payload,
        baseUrl: payload.base_url ? normalizeBaseUrl(payload.base_url) : baseUrl,
      };
    } finally {
      clearTimeout(timeout);
    }
  }

  private requireExecuteResult(
    response: HranaPipelineResponse,
    operation: string
  ): HranaStmtResult {
    const result = response.results[0];
    if (!result || result.type !== "ok" || result.response.type !== "execute") {
      if (result?.type === "error") {
        throw new TursoHttpError(
          result.error.message ?? `Turso could not ${operation}.`,
          result.error.code
        );
      }
      throw new TursoHttpError(`Turso did not return a result while attempting to ${operation}.`);
    }
    return result.response.result;
  }

  private requireSuccessfulClose(response: HranaPipelineResponse): void {
    const result = response.results[1];
    if (!result) return;
    if (result.type === "error") {
      throw new TursoHttpError(
        result.error.message ?? "Turso could not close the pipeline.",
        result.error.code
      );
    }
  }

  async execute<Row extends object = Record<string, unknown>>(
    sql: string,
    args: TursoValue[] = []
  ): Promise<TursoQueryResult<Row>> {
    const statement = {
      type: "execute",
      stmt: { sql, args: args.map(toHranaValue), want_rows: true },
    };
    const { response } = await this.pipeline(null, [statement, { type: "close" }]);
    const result = this.requireExecuteResult(response, "execute the SQL statement");
    this.requireSuccessfulClose(response);
    return this.mapResult<Row>(result);
  }

  async transaction<T>(work: (transaction: {
    execute: <Row extends object = Record<string, unknown>>(
      sql: string,
      args?: TursoValue[]
    ) => Promise<TursoQueryResult<Row>>;
  }) => Promise<T>): Promise<T> {
    let baton: string | null = null;
    let baseUrl = this.config.url;
    const begin = await this.pipeline(null, [
      { type: "execute", stmt: { sql: "BEGIN IMMEDIATE", args: [], want_rows: false } },
    ]);
    baton = begin.response.baton;
    baseUrl = begin.baseUrl;
    this.requireExecuteResult(begin.response, "begin a transaction");
    if (!baton) throw new TursoHttpError("Turso did not keep the transaction stream open.");

    const tx = {
      execute: async <Row extends object = Record<string, unknown>>(
        sql: string,
        args: TursoValue[] = []
      ) => {
        if (!baton) throw new TursoHttpError("The Turso transaction is no longer active.");
        const result = await this.pipeline(baton, [
          { type: "execute", stmt: { sql, args: args.map(toHranaValue), want_rows: true } },
        ], baseUrl);
        baton = result.response.baton;
        baseUrl = result.baseUrl;
        const item = result.response.results[0];
        if (!item || item.type !== "ok" || item.response.type !== "execute") {
          if (item?.type === "error") {
            throw new TursoHttpError(item.error.message ?? "Turso could not execute the transaction statement.", item.error.code);
          }
          throw new TursoHttpError("Turso did not return a transaction statement result.");
        }
        return this.mapResult<Row>(item.response.result);
      },
    };

    try {
      const value = await work(tx);
      if (!baton) throw new TursoHttpError("The Turso transaction stream closed unexpectedly.");
      const committed = await this.pipeline(baton, [
        { type: "execute", stmt: { sql: "COMMIT", args: [], want_rows: false } },
        { type: "close" },
      ], baseUrl);
      this.requireExecuteResult(committed.response, "commit the transaction");
      this.requireSuccessfulClose(committed.response);
      baton = null;
      return value;
    } catch (error) {
      if (baton) {
        try {
          await this.pipeline(baton, [
            { type: "execute", stmt: { sql: "ROLLBACK", args: [], want_rows: false } },
            { type: "close" },
          ], baseUrl);
        } catch {
          // The server may already have invalidated the stream after a transport error.
        }
      }
      throw error;
    }
  }

  private mapResult<Row extends object>(
    result: HranaStmtResult
  ): TursoQueryResult<Row> {
    const columns = (result.cols ?? []).map((column) => column.name);
    const rows = (result.rows ?? []).map((values) => {
      const row: Record<string, unknown> = {};
      values.forEach((value, index) => {
        row[columns[index] ?? String(index)] = fromHranaValue(value);
      });
      return row as unknown as Row;
    });
    return {
      rows,
      columns,
      rowsAffected: result.affected_row_count ?? 0,
      lastInsertRowid: result.last_insert_rowid ? BigInt(result.last_insert_rowid) : null,
    };
  }
}
