# PashuVaani 2.0 — V1 Audit and M1 Foundation Plan

Audit baseline: GitHub `main` at the time this document was created.

## Executive summary

V1 is a single-farm Next.js application backed by synchronous, local SQLite. It already has useful domain workflows (animals, milk, health records, reminders, dashboard and voice assistant), but it is not yet safe or deployable as a multi-farmer Netlify application. The first V2 milestone must establish remote persistence, authentication, farm ownership and tenant isolation before adding new product modules.

## Verified V1 findings

### Runtime and persistence

- `src/lib/db.ts` imports Node's `DatabaseSync` from `node:sqlite`.
- The database path defaults to `data/pashuvaani.db` or `PASHUVAANI_DB_PATH`.
- Schema initialization runs inside `getDb()` and is cached in `globalThis`.
- The current schema version constant is 3.
- Schema initialization creates tables and also inserts a default farm settings row and a demo animal named Gauri when the corresponding tables are empty.
- The database is synchronous and filesystem-backed. It does not use `TURSO_DATABASE_URL` or `TURSO_AUTH_TOKEN`.
- `package.json` does not currently include `@libsql/client`, Drizzle, Better Auth or Zod.

### Current tables

- `animals`
- `health_records`
- `milk_records`
- `reminders`
- `farm_settings`
- `assistant_turns`

There are no user, session, farm or farm-membership tables in the audited schema.

### Current data model constraints

- `animals.tag_number` is globally unique. V2 must make the uniqueness scope per farm.
- `milk_records` has a unique constraint on `(animal_id, record_date)`, which represents one combined daily total per animal.
- Health records, reminders, milk records and assistant turns are linked to animals or global application state, not to a farm tenant.
- `farm_settings` is a singleton row constrained by `id = 1`.
- Existing IDs are SQLite integer autoincrement IDs. Migration must preserve relationships and should avoid changing IDs unless necessary.

### Repository layer

The current `src/lib/repositories/farm-repository.ts` exposes synchronous operations for:

- Farm settings read/update
- Animal list/read/create/update/delete and tag lookup
- Health record list/create/delete
- Milk record list/read/create/update/delete, trends and summaries
- Reminder list/read/create/update/delete
- Animal profile and dashboard aggregation
- Assistant turn create/update/list/clear

Repository queries currently scope by animal IDs or global filters only. They do not accept a trusted farm scope. V2 must derive the farm ID from the authenticated session and pass that trusted scope through services and repositories.

### Current API surface

- `/api/animals` and `/api/animals/[id]`
- `/api/animals/[id]/health`
- `/api/animals/[id]/milk`
- `/api/animals/[id]/timeline`
- `/api/dashboard`
- `/api/health-records`
- `/api/milk` and `/api/milk/[id]`
- `/api/reminders` and `/api/reminders/[id]`
- `/api/settings`
- `/api/assistant`, `/api/assistant/history`, `/api/assistant/speak`, `/api/assistant/transcribe`
- `/api/uploads`
- `/api/health` and `/api/health/diagnostics`

The audited data APIs call the synchronous repository directly. No authentication or farm membership enforcement was found in the inspected route handlers.

### Assistant state

- Assistant turns and pending action JSON are persisted in `assistant_turns`.
- Pending action state is currently stored in the same local SQLite database.
- Assistant history and actions are not tenant-scoped.
- Confirmation and discard operations currently address turns by numeric ID; V2 must verify both farm ownership and user authorization before mutating a turn.
- AI is invoked in the assistant engine, while execution is handled by application code. Preserve this separation and make domain services the only write path.

### File uploads

- There is an `/api/uploads` endpoint and animal photo UI.
- V2 must inspect and replace any production dependency on local filesystem uploads with durable object storage. Do not assume Netlify function storage is persistent.

## M1 target architecture

- Next.js App Router and Route Handlers remain the application boundary.
- Better Auth manages users and sessions, subject to confirming adapter compatibility with the selected libSQL/Drizzle versions.
- Turso/libSQL is the hosted relational database.
- Drizzle ORM and versioned SQL migrations provide typed schema and controlled migration execution.
- Domain services enforce business rules.
- Repository functions become asynchronous and require an explicit trusted farm scope for farm-owned data.
- All authenticated API handlers obtain the farm from the session/membership resolver; never trust a client-supplied farm ID by itself.
- Local development uses a local libSQL database through the same async client/repository contracts.
- Object storage is a separate adapter for persistent animal photos.

## Proposed tenant model

### Identity tables

- `users`
- `sessions`
- `accounts`
- `verifications`
- `farms`
- `farm_members`

### Farm-owned domain tables

- `animals`
- `health_records`
- `milk_records`
- `reminders`
- `assistant_conversations`
- `assistant_turns`
- `pending_actions`
- Future vaccination, treatment, breeding, pregnancy, calving, task and notification tables

Every farm-owned row must carry `farm_id`. For child records, enforce consistency between `farm_id` and the referenced animal, ideally through composite foreign keys or service-level transactional validation plus appropriate constraints.

Use a composite unique index on `(farm_id, tag_number)` rather than global tag uniqueness.

Move settings to a farm-scoped table keyed by `farm_id`; user preferences remain user-scoped.

## Migration strategy (data-preserving)

1. Back up the V1 SQLite database and record baseline row counts per table.
2. Add the asynchronous libSQL client and Drizzle schema/migration tooling without removing the V1 database adapter yet.
3. Create identity and farm tables.
4. Create a designated legacy owner account and a legacy farm. Do not invent credentials; bootstrap ownership through a one-time secure setup flow or explicit environment-configured admin process.
5. Add nullable `farm_id` columns to existing farm-owned tables and backfill all legacy rows to the legacy farm.
6. Migrate singleton farm settings into the legacy farm's settings.
7. Preserve animal and child-record IDs and verify foreign keys, counts and representative joins.
8. Add required indexes and constraints after backfill.
9. Add authentication and a trusted active-farm resolver.
10. Convert repositories and route handlers to async, farm-scoped operations.
11. Remove demo seeding from production initialization. Keep demo data as an explicit development-only seed command.
12. Switch production to Turso only after migration verification and rollback planning.
13. Keep the original SQLite file untouched until production data has been validated and a restore has been tested.

Do not attempt a one-shot schema rewrite while the current V1 app is the only source of existing data.

## M1 implementation slices

### M1.0 — Baseline and safety
- Document existing API behavior and data invariants.
- Add or identify tests for critical V1 workflows.
- Define backup, restore and migration verification procedure.

### M1.1 — Database foundation
- Add libSQL and Drizzle dependencies.
- Define Drizzle schema and migration runner.
- Implement local and remote async database configuration.
- Add health diagnostics that report provider and connectivity without exposing secrets.
- Do not switch existing routes yet.

### M1.2 — Identity and farm bootstrap
- Integrate Better Auth.
- Add farm and membership schema.
- Implement registration, login, session and onboarding.
- Create one owner membership for each new farm.
- Ensure no demo farm/animal is created for real users.

### M1.3 — Legacy migration
- Build a one-time import command for SQLite to Turso.
- Preserve IDs, records, timestamps and relationships.
- Provide dry-run output and row-count verification.
- Require explicit source/target configuration; never log credentials.

### M1.4 — Tenant-safe repositories and APIs
- Convert repositories to async.
- Require trusted `farmId` in all farm-owned queries.
- Scope every GET, POST, PATCH and DELETE operation.
- Check that referenced animal IDs belong to the active farm.
- Scope assistant history, pending actions, confirmation and discard operations.
- Add cross-tenant denial tests.

### M1.5 — Netlify verification
- Deploy preview using Turso environment variables.
- Test registration, login, farm creation and animal registration.
- Verify data persists across separate function invocations and redeploys.
- Verify unauthorized and cross-farm requests fail.
- Verify migrations are not run automatically per serverless request.

## Acceptance criteria

- Two separately registered farmers create separate farms.
- Farmer A cannot list, read, update or delete Farmer B's animals, milk, health records, reminders or assistant turns, even when guessing numeric IDs.
- Duplicate animal tags are rejected within one farm but permitted across different farms.
- New user onboarding creates no fake/demo animal.
- Existing V1 data is imported with matching row counts and preserved relationships.
- Animal registration and dashboard work against Turso on Netlify.
- Database health diagnostics accurately distinguish missing configuration, connection failure and healthy connectivity without leaking tokens.
- Pending assistant actions are farm-scoped and remain durable.
- Local development and Netlify use the same repository interfaces.

## Explicitly deferred

Breeding, pregnancy, calving, vaccination-specific workflows, push notifications, advanced analytics, PWA enhancements and subscription billing are not part of M1. Keep the current V1 workflows stable while the foundation is migrated.

## Open implementation checks

Before selecting exact dependency versions, verify current Better Auth + Drizzle + libSQL adapter compatibility and Netlify's current Next.js runtime requirements. Pin compatible versions and commit the lockfile. Do not infer successful builds or deployment until CI and a Netlify preview confirm them.
