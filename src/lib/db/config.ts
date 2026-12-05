import path from "node:path";
import { getTursoConfig } from "./turso-http.ts";

export type DatabaseProvider = "sqlite" | "turso";

export type DatabaseConfig =
  | { provider: "sqlite"; filePath: string }
  | { provider: "turso"; url: string; authToken: string; requestTimeoutMs: number };

export function getDatabaseConfig(
  env: NodeJS.ProcessEnv = process.env,
  cwd = process.cwd()
): DatabaseConfig {
  const providerValue = env.PASHUVAANI_DATABASE_PROVIDER?.trim().toLowerCase() || "sqlite";
  if (providerValue !== "sqlite" && providerValue !== "turso") {
    throw new Error("PASHUVAANI_DATABASE_PROVIDER must be either 'sqlite' or 'turso'.");
  }

  if (providerValue === "turso") {
    const config = getTursoConfig(env);
    if (!config) {
      throw new Error(
        "Turso is selected but TURSO_DATABASE_URL and TURSO_AUTH_TOKEN are not configured."
      );
    }
    return { provider: "turso", ...config };
  }

  const configuredPath = env.PASHUVAANI_DB_PATH?.trim() || "./data/pashuvaani.db";
  return {
    provider: "sqlite",
    filePath: path.isAbsolute(configuredPath) ? configuredPath : path.resolve(cwd, configuredPath),
  };
}
