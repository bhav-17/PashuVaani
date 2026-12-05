import { NextResponse } from "next/server";
import { badRequest, conflict, created, serverError } from "@/lib/http";
import { getDb } from "@/lib/db";
import { createAccount } from "@/lib/auth/accounts";
import { hashPassword } from "@/lib/auth/password";
import { createEmailVerificationToken } from "@/lib/auth/email-verification";
import { sendTransactionalEmail } from "@/lib/email/resend";
import { consumeAuthRateLimit, getAuthRateLimitKey, rateLimitResponse } from "@/lib/auth/rate-limit";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const limit = consumeAuthRateLimit(getAuthRateLimitKey(request, "register"), 8, 60 * 60 * 1000, getDb());
    if (!limit.allowed) return rateLimitResponse(limit.retryAfterSeconds);

    const body = (await request.json().catch(() => null)) as
      | Record<string, unknown>
      | null;
    if (!body || Array.isArray(body)) return badRequest("A valid JSON body is required.");

    const name = typeof body.name === "string" ? body.name.trim() : "";
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";
    const farmName =
      typeof body.farmName === "string" && body.farmName.trim()
        ? body.farmName.trim()
        : name
          ? `${name}'s Farm`
          : "";
    const location = typeof body.location === "string" ? body.location.trim() : "";

    if (name.length < 2 || name.length > 80) {
      return badRequest("Name must be between 2 and 80 characters.");
    }
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return badRequest("Enter a valid email address.");
    }
    if (password.length < 12 || password.length > 128) {
      return badRequest("Password must be between 12 and 128 characters.");
    }
    if (!farmName || farmName.length > 100 || location.length > 160) {
      return badRequest("Check your farm name and location.");
    }

    const appUrlValue = process.env.PASHUVAANI_APP_URL?.trim();
    if (!appUrlValue || !process.env.RESEND_API_KEY?.trim() || !process.env.RESEND_FROM_EMAIL?.trim()) {
      return NextResponse.json(
        { error: "Registration is temporarily unavailable because email verification is not configured." },
        { status: 503 }
      );
    }

    let appUrl: URL;
    try {
      appUrl = new URL(appUrlValue);
    } catch {
      return NextResponse.json({ error: "Registration email configuration is invalid." }, { status: 503 });
    }
    if (!["http:", "https:"].includes(appUrl.protocol) || (process.env.NODE_ENV === "production" && appUrl.protocol !== "https:")) {
      return NextResponse.json({ error: "Registration email configuration is invalid." }, { status: 503 });
    }

    const account = createAccount({
      name,
      email,
      passwordHash: hashPassword(password),
      farmName,
      location,
    });
    if (!account) return conflict("An account with this email already exists.");

    const verification = createEmailVerificationToken(account.user.id);
    const verificationUrl = new URL("/verify-email", appUrl);
    verificationUrl.searchParams.set("token", verification.token);
    const htmlEscapes: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    const safeName = name.replace(/[&<>"']/g, (character) => htmlEscapes[character] ?? character);

    try {
      await sendTransactionalEmail({
        to: email,
        subject: "Verify your PashuVaani account",
        html: `<div style="font-family:Arial,sans-serif;line-height:1.6;color:#24352b"><h1>Welcome to PashuVaani, ${safeName}</h1><p>Confirm your email address to activate your farmer account.</p><p><a href="${verificationUrl.toString()}" style="display:inline-block;padding:12px 18px;background:#245b42;color:#fff;text-decoration:none;border-radius:8px">Verify email address</a></p><p>This link expires in 24 hours and can be used once.</p><p>If you did not create this account, you can ignore this email.</p></div>`,
        text: `Welcome to PashuVaani, ${name}. Verify your email address: ${verificationUrl.toString()}\n\nThis link expires in 24 hours and can be used once. If you did not create this account, ignore this email.`,
      });
    } catch {
      return NextResponse.json(
        { error: "Your account was created, but the verification email could not be sent. Please request another email from the sign-in page." },
        { status: 503 }
      );
    }

    return created({
      user: account.user,
      farm: account.farm,
      verificationRequired: true,
      message: "Check your inbox for a verification link.",
    });
  } catch (error) {
    return serverError(error, "Could not create your account.");
  }
}
