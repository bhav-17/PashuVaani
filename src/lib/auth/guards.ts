import { NextResponse } from "next/server";
import {
  getAuthenticatedFarmContextAsync,
  type AuthenticatedFarmContext,
} from "@/lib/auth/session";
import {
  hasFarmPermission,
  type FarmPermission,
} from "@/lib/auth/permissions";

export type FarmContextResult =
  | { ok: true; context: AuthenticatedFarmContext }
  | { ok: false; response: NextResponse };

export async function requireFarmContext(): Promise<FarmContextResult> {
  const context = await getAuthenticatedFarmContextAsync();
  if (!context) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      ),
    };
  }

  return { ok: true, context };
}

export async function requireFarmPermission(
  permission: FarmPermission
): Promise<FarmContextResult> {
  const auth = await requireFarmContext();
  if (!auth.ok) return auth;

  if (!hasFarmPermission(auth.context.farm.role, permission)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "You do not have permission to perform this action." },
        { status: 403 }
      ),
    };
  }

  return auth;
}
