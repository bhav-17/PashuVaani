import { NextResponse } from "next/server";
import {
  getAuthenticatedFarmContext,
  type AuthenticatedFarmContext,
} from "@/lib/auth/session";

export type FarmContextResult =
  | { ok: true; context: AuthenticatedFarmContext }
  | { ok: false; response: NextResponse };

export async function requireFarmContext(): Promise<FarmContextResult> {
  const context = await getAuthenticatedFarmContext();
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
