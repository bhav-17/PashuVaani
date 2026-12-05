import { NextResponse } from "next/server";
import { findUserForLoginAsync } from "@/lib/auth/async-accounts";
import { createPasswordResetTokenAsync } from "@/lib/auth/async-password-reset";
import { sendTransactionalEmail } from "@/lib/email/resend";
import { consumeAuthRateLimitAsync } from "@/lib/auth/async-rate-limit";
import { getAuthRateLimitKey, rateLimitResponse } from "@/lib/auth/rate-limit";
import { badRequest } from "@/lib/http";

export const runtime = "nodejs";

const genericMessage =
  "If a verified account exists for this address, password reset instructions have been sent.";

function escapeHtml(value: string): string {
  const entities: Record<string, string> = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  };
  return value.replace(/[&<>"']/g, (character) => entities[character] ?? character);
}

export async function POST(request: Request) {
  const limit = await consumeAuthRateLimitAsync(
    getAuthRateLimitKey(request, "password-reset"),
    4,
    60 * 60 * 1000
  );
  if (!limit.allowed) return rateLimitResponse(limit.retryAfterSeconds);

  const body = (await request.json().catch(() => null)) as
    | Record<string, unknown>
    | null;
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return badRequest("Enter a valid email address.");
  }

  const appUrlValue = process.env.PASHUVAANI_APP_URL?.trim();
  if (!appUrlValue || !process.env.RESEND_API_KEY?.trim() || !process.env.RESEND_FROM_EMAIL?.trim()) {
    return NextResponse.json({ error: "Email delivery is temporarily unavailable." }, { status: 503 });
  }

  let appUrl: URL;
  try {
    appUrl = new URL(appUrlValue);
  } catch {
    return NextResponse.json({ error: "Email delivery is temporarily unavailable." }, { status: 503 });
  }
  if (!["http:", "https:"].includes(appUrl.protocol) || (process.env.NODE_ENV === "production" && appUrl.protocol !== "https:")) {
    return NextResponse.json({ error: "Email delivery is temporarily unavailable." }, { status: 503 });
  }

  const user = await findUserForLoginAsync(email);
  if (user?.emailVerified) {
    const reset = await createPasswordResetTokenAsync(user.id);
    const resetUrl = new URL("/reset-password", appUrl);
    resetUrl.searchParams.set("token", reset.token);
    try {
      await sendTransactionalEmail({
        to: user.email,
        subject: "Reset your PashuVaani password",
        html: `<div style="font-family:Arial,sans-serif;line-height:1.6;color:#24352b"><h1>Hello ${escapeHtml(user.name)}</h1><p>We received a request to reset your PashuVaani password.</p><p><a href="${resetUrl.toString()}">Choose a new password</a></p><p>This link expires in one hour and can be used once. If you did not request a reset, ignore this email.</p></div>`,
        text: `Hello ${user.name}. Reset your PashuVaani password: ${resetUrl.toString()}\n\nThis link expires in one hour and can be used once. If you did not request a reset, ignore this email.`,
      });
    } catch {
      // Keep the response identical to avoid revealing account existence.
    }
  }

  return NextResponse.json({ message: genericMessage }, { status: 202 });
}
