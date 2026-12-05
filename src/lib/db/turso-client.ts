import { getDatabaseConfig } from "./config.ts";
import { TursoHttpClient } from "./turso-http.ts";

let singleton: TursoHttpClient | null = null;

export function createTursoClient(
  config: { url: string; authToken: string; requestTimeoutMs: number },
  fetcher: typeof fetch = fetch
): TursoHttpClient {
  return new TursoHttpClient(config, fetcher);
}

export function getTursoClient(): TursoHttpClient {
  const config = getDatabaseConfig();
  if (config.provider !== "turso") {
    throw new Error(
      "Turso client requested while PASHUVAANI_DATABASE_PROVIDER is not set to 'turso'."
    );
  }
  if (!singleton) {
    singleton = createTursoClient(config);
  }
  return singleton;
}

export async function checkTursoConnectivity(
  client: TursoHttpClient = getTursoClient()
): Promise<{ ok: true; latencyMs: number }> {
  const startedAt = Date.now();
  const result = await client.execute<{ ready: number }>("SELECT 1 AS ready");
  if (result.rows[0]?.ready !== 1) {
    throw new Error("Turso connectivity check returned an unexpected result.");
  }
  return { ok: true, latencyMs: Date.now() - startedAt };
}
