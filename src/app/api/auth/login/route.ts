import { NextResponse } from "next/server";
import { findUserForLoginAsync } from "@/lib/auth/async-accounts";
import { verifyPassword } from "@/lib/auth/password";
import { createUserSession } from "@/lib/auth/session";
import { badRequest, serverError } from "@/lib/http";
import { clearAuthRateLimitAsync, consumeAuthRateLimitAsync } from "@/lib/auth/async-rate-limit";
import { getAuthRateLimitKey, rateLimitResponse } from "@/lib/auth/rate-limit";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const ipLimit = await consumeAuthRateLimitAsync(getAuthRateLimitKey(request, "login"), 30, 15 * 60 * 1000);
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

    const emailLimit = await consumeAuthRateLimitAsync(getAuthRateLimitKey(request, "login-email", email), 8, 15 * 60 * 1000);
    if (!emailLimit.allowed) return rateLimitResponse(emailLimit.retryAfterSeconds);

    const user = await findUserForLoginAsync(email);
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

    await clearAuthRateLimitAsync(getAuthRateLimitKey(request, "login-email", email));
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
