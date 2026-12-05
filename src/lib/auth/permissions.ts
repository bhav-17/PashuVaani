export type FarmRole = "owner" | "manager" | "worker" | "vet";

export type FarmPermission =
  | "animals:read"
  | "animals:write"
  | "milk:read"
  | "milk:write"
  | "health:read"
  | "health:write"
  | "health:delete"
  | "reminders:read"
  | "reminders:write"
  | "reminders:delete"
  | "settings:read"
  | "settings:write"
  | "assistant:use"
  | "farm:members:manage";

const ROLE_PERMISSIONS: Record<FarmRole, readonly FarmPermission[]> = {
  owner: [
    "animals:read", "animals:write",
    "milk:read", "milk:write",
    "health:read", "health:write", "health:delete",
    "reminders:read", "reminders:write", "reminders:delete",
    "settings:read", "settings:write",
    "assistant:use", "farm:members:manage",
  ],
  manager: [
    "animals:read", "animals:write",
    "milk:read", "milk:write",
    "health:read", "health:write", "health:delete",
    "reminders:read", "reminders:write", "reminders:delete",
    "settings:read", "settings:write",
    "assistant:use",
  ],
  worker: [
    "animals:read",
    "milk:read", "milk:write",
    "health:read",
    "reminders:read", "reminders:write",
    "assistant:use",
  ],
  vet: [
    "animals:read",
    "health:read", "health:write",
    "reminders:read",
    "assistant:use",
  ],
};

export function hasFarmPermission(
  role: FarmRole,
  permission: FarmPermission
): boolean {
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}

export function getFarmPermissions(role: FarmRole): readonly FarmPermission[] {
  return [...(ROLE_PERMISSIONS[role] ?? [])];
}

export function canExecuteAssistantAction(
  role: FarmRole,
  actionType: unknown
): boolean {
  const permission: FarmPermission | null =
    actionType === "log_health"
      ? "health:write"
      : actionType === "log_milk"
        ? "milk:write"
        : actionType === "create_reminder"
          ? "reminders:write"
          : null;

  return permission !== null && hasFarmPermission(role, permission);
}
