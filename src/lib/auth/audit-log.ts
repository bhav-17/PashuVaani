import { randomUUID } from "node:crypto";
import { getDb } from "../db.ts";

export type FarmAuditAction =
  | "animal.created"
  | "animal.updated"
  | "animal.deleted"
  | "milk.created"
  | "milk.updated"
  | "milk.deleted"
  | "health.created"
  | "health.deleted"
  | "reminder.created"
  | "reminder.updated"
  | "reminder.deleted"
  | "settings.updated"
  | "assistant.action.confirmed"
  | "farm.member.invited"
  | "farm.member.role_changed"
  | "farm.member.removed";

export interface FarmAuditEventInput {
  farmId: string;
  actorUserId: string | null;
  action: FarmAuditAction;
  entityType: string;
  entityId?: string | number | null;
  metadata?: Record<string, string | number | boolean | null>;
}

export interface FarmAuditEvent {
  id: string;
  farmId: string;
  actorUserId: string | null;
  action: FarmAuditAction;
  entityType: string;
  entityId: string | null;
  metadata: Record<string, string | number | boolean | null>;
  createdAt: string;
}

function sanitizeMetadata(
  metadata: FarmAuditEventInput["metadata"]
): Record<string, string | number | boolean | null> {
  if (!metadata) return {};
  const safe: Record<string, string | number | boolean | null> = {};
  for (const [key, value] of Object.entries(metadata).slice(0, 24)) {
    if (/(password|token|secret|email|authorization|cookie)/i.test(key)) continue;
    if (
      typeof value === "string" ||
      typeof value === "number" ||
      typeof value === "boolean" ||
      value === null
    ) {
      safe[key.slice(0, 64)] = typeof value === "string" ? value.slice(0, 256) : value;
    }
  }
  return safe;
}

export function recordFarmAuditEvent(input: FarmAuditEventInput): string {
  const id = randomUUID();
  const metadata = sanitizeMetadata(input.metadata);
  getDb().prepare(
    `INSERT INTO farm_audit_logs
      (id, farm_id, actor_user_id, action, entity_type, entity_id, metadata_json)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    input.farmId,
    input.actorUserId,
    input.action,
    input.entityType.slice(0, 64),
    input.entityId === undefined || input.entityId === null ? null : String(input.entityId).slice(0, 128),
    JSON.stringify(metadata)
  );
  return id;
}

export function listFarmAuditEvents(
  farmId: string,
  options: { limit?: number; before?: string } = {}
): FarmAuditEvent[] {
  const limit = Math.max(1, Math.min(100, Math.floor(options.limit ?? 50)));
  const rows = getDb().prepare(
    `SELECT id, farm_id, actor_user_id, action, entity_type, entity_id, metadata_json, created_at
     FROM farm_audit_logs
     WHERE farm_id = ? AND (? IS NULL OR created_at < ?)
     ORDER BY created_at DESC, id DESC
     LIMIT ?`
  ).all(farmId, options.before ?? null, options.before ?? null, limit) as Array<{
    id: string;
    farm_id: string;
    actor_user_id: string | null;
    action: FarmAuditAction;
    entity_type: string;
    entity_id: string | null;
    metadata_json: string;
    created_at: string;
  }>;

  return rows.map((row) => ({
    id: row.id,
    farmId: row.farm_id,
    actorUserId: row.actor_user_id,
    action: row.action,
    entityType: row.entity_type,
    entityId: row.entity_id,
    metadata: JSON.parse(row.metadata_json) as Record<string, string | number | boolean | null>,
    createdAt: row.created_at,
  }));
}
