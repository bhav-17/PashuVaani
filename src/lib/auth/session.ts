import { createHash, randomBytes, randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { getAppDatabase } from "@/lib/db/async-database";
import {
  createSessionRecordAsync,
  deleteSessionByTokenHashAsync,
  findFarmContextByTokenHashAsync,
  findSessionUserByTokenHashAsync,
  setActiveFarmByTokenHashAsync,
} from "@/lib/auth/async-sessions";

export const SESSION_COOKIE_NAME = "pashuvaani_session";
export const SESSION_DURATION_MS = 30 * 24 * 60 * 60 * 1000;

export interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
}

export interface AuthenticatedFarmContext {
  user: AuthenticatedUser;
  farm: {
    id: string;
    name: string;
    location: string;
    role: "owner" | "manager" | "worker" | "vet";
  };
}

function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function createUserSession(
  userId: string,
  userAgent?: string | null
): Promise<string> {
  const database = getAppDatabase();
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DURATION_MS).toISOString();
  const now = new Date().toISOString();

  await database.execute("DELETE FROM user_sessions WHERE expires_at <= ?", [now]);
  await database.execute("DELETE FROM password_reset_tokens WHERE expires_at <= ?", [now]);
  await createSessionRecordAsync({
    id: randomUUID(),
    userId,
    tokenHash: hashSessionToken(token),
    expiresAt,
    userAgent,
  }, database);

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure:
      process.env.NODE_ENV === "production" &&
      process.env.PASHUVAANI_COOKIE_SECURE?.trim().toLowerCase() !== "false",
    sameSite: "lax",
    path: "/",
    expires: new Date(expiresAt),
  });

  return expiresAt;
}

export async function getAuthenticatedUser(): Promise<AuthenticatedUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;

  const row = await findSessionUserByTokenHashAsync(
    hashSessionToken(token),
    new Date().toISOString()
  );
  if (!row) {
    cookieStore.delete(SESSION_COOKIE_NAME);
    return null;
  }

  return {
    id: row.id,
    name: row.name,
    email: row.email,
    emailVerified: row.emailVerified,
  };
}

export async function destroyUserSession(): Promise<void> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (token) {
    await deleteSessionByTokenHashAsync(hashSessionToken(token));
  }
  cookieStore.delete(SESSION_COOKIE_NAME);
}

export async function getAuthenticatedFarmContext(): Promise<AuthenticatedFarmContext | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;

  const context = await findFarmContextByTokenHashAsync(
    hashSessionToken(token),
    new Date().toISOString()
  );
  if (!context) return null;
  return context;
}

export async function setActiveFarmForCurrentSession(farmId: string): Promise<boolean> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return false;

  return setActiveFarmByTokenHashAsync(
    hashSessionToken(token),
    farmId,
    new Date().toISOString()
  );
}
