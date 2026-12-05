import { NextResponse } from "next/server";
import { listUserFarms } from "@/lib/auth/accounts";
import { getAuthenticatedUser } from "@/lib/auth/session";

export const runtime = "nodejs";

export async function GET() {
  try {
    const user = await getAuthenticatedUser();
    if (!user) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }
    return NextResponse.json({ farms: listUserFarms(user.id) });
  } catch {
    return NextResponse.json({ error: "Could not load your farms." }, { status: 500 });
  }
}
