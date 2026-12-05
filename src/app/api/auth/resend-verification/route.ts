import { NextResponse } from "next/server";
import { findUserForLoginAsync } from "@/lib/auth/async-accounts";
import { createEmailVerificationTokenAsync } from "@/lib/auth/async-email-verification";
import { sendTransactionalEmail } from "@/lib/email/resend";
import { consumeAuthRateLimitAsync } from "@/lib/auth/async-rate-limit";
import { getAuthRateLimitKey, rateLimitResponse } from "@/lib/auth/rate-limit";
import { badRequest } from "@/lib/http";

export const runtime = "nodejs";

const genericMessage =
  "If an unverified account exists for this address, a new verification email has been sent.";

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
    getAuthRateLimitKey(request, "resend-verification"),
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
    return NextResponse.json(
      { error: "Email delivery is temporarily unavailable." },
      { status: 503 }
    );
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
  if (user && !user.emailVerified) {
    const verification = await createEmailVerificationTokenAsync(user.id);
    const verificationUrl = new URL("/verify-email", appUrl);
    verificationUrl.searchParams.set("token", verification.token);
    try {
      await sendTransactionalEmail({
        to: user.email,
        subject: "Verify your PashuVaani account",
        html: `<div style="font-family:Arial,sans-serif;line-height:1.6;color:#24352b"><h1>Hello ${escapeHtml(user.name)}</h1><p>Use the link below to verify your PashuVaani account.</p><p><a href="${verificationUrl.toString()}">Verify email address</a></p><p>This link expires in 24 hours and can only be used once.</p></div>`,
        text: `Hello ${user.name}. Verify your PashuVaani account: ${verificationUrl.toString()}\n\nThis link expires in 24 hours and can only be used once.`,
      });
    } catch {
      // Keep the response identical to avoid exposing account existence.
    }
  }

  return NextResponse.json({ message: genericMessage }, { status: 202 });
}
