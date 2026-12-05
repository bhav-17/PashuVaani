import { getDatabaseConfig } from "../src/lib/db/config.ts";
import { INITIAL_TURSO_SCHEMA } from "../src/lib/db/migrations/0001_initial_schema.ts";
import { runTursoMigrations } from "../src/lib/db/migrations.ts";
import { getTursoClient } from "../src/lib/db/turso-client.ts";

async function main() {
  const config = getDatabaseConfig();
  if (config.provider !== "turso") {
    throw new Error(
      "Database migration command requires PASHUVAANI_DATABASE_PROVIDER=turso."
    );
  }

  const result = await runTursoMigrations(getTursoClient(), [INITIAL_TURSO_SCHEMA]);
  if (result.applied.length) {
    process.stdout.write(`Applied migrations: ${result.applied.join(", ")}\n`);
  }
  if (result.skipped.length) {
    process.stdout.write(`Already applied: ${result.skipped.join(", ")}\n`);
  }
  if (!result.applied.length && !result.skipped.length) {
    process.stdout.write("Database schema is up to date.\n");
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Unknown migration error.";
  process.stderr.write(`Turso migration failed: ${message}\n`);
  process.exitCode = 1;
});
