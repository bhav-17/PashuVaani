import { NextResponse } from "next/server";
import { listUserFarmsAsync } from "@/lib/auth/accounts";
import { getAuthenticatedFarmContextAsync } from "@/lib/auth/session";

export const runtime = "nodejs";

export async function GET() {
  try {
    const context = await getAuthenticatedFarmContextAsync();
    if (!context) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }
    return NextResponse.json({
      farms: await listUserFarmsAsync(context.user.id),
      activeFarmId: context.farm.id,
    });
  } catch {
    return NextResponse.json({ error: "Could not load your farms." }, { status: 500 });
  }
}
