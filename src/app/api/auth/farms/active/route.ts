import { NextResponse } from "next/server";
import { setActiveFarmForCurrentSessionAsync } from "@/lib/auth/session";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as
      | Record<string, unknown>
      | null;
    const farmId = body && typeof body.farmId === "string" ? body.farmId.trim() : "";
    if (!farmId || farmId.length > 128) {
      return NextResponse.json({ error: "A valid farm is required." }, { status: 400 });
    }

    const switched = await setActiveFarmForCurrentSessionAsync(farmId);
    if (!switched) {
      return NextResponse.json(
        { error: "That farm is not available to your account." },
        { status: 403 }
      );
    }

    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: "Could not switch farms." }, { status: 500 });
  }
}
