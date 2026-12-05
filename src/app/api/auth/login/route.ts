import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { findUserForLogin } from "@/lib/auth/accounts";
import { verifyPassword } from "@/lib/auth/password";
import { createUserSession } from "@/lib/auth/session";
import { badRequest, serverError } from "@/lib/http";
import { clearAuthRateLimit, consumeAuthRateLimit, getAuthRateLimitKey, rateLimitResponse } from "@/lib/auth/rate-limit";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const ipLimit = consumeAuthRateLimit(getAuthRateLimitKey(request, "login"), 30, 15 * 60 * 1000, getDb());
    if (!ipLimit.allowed) return rateLimitResponse(ipLimit.retryAfterSeconds);

    const body = (await request.json().catch(() => null)) as
      | Record<string, unknown>
      | null;
    if (!body || Array.isArray(body)) return badRequest("A valid JSON body is required.");

    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";
    if (!email || !password || email.length > 254 || password.length > 128) {
      return badRequest("Email and password are required.");
    }

    const emailLimit = consumeAuthRateLimit(getAuthRateLimitKey(request, "login-email", email), 8, 15 * 60 * 1000, getDb());
    if (!emailLimit.allowed) return rateLimitResponse(emailLimit.retryAfterSeconds);

    const user = findUserForLogin(email);
    const valid = Boolean(user?.passwordHash && verifyPassword(password, user.passwordHash));
    if (!user || !valid) {
      return NextResponse.json(
        { error: "Email or password is incorrect." },
        { status: 401 }
      );
    }

    if (!user.emailVerified) {
      return NextResponse.json(
        {
          error: "Please verify your email address before signing in.",
          verificationRequired: true,
        },
        { status: 403 }
      );
    }

    clearAuthRateLimit(getDb(), getAuthRateLimitKey(request, "login-email", email));
    await createUserSession(user.id, request.headers.get("user-agent"));
    return NextResponse.json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        emailVerified: user.emailVerified,
      },
    });
  } catch (error) {
    return serverError(error, "Could not sign in.");
  }
}
