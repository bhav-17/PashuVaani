import { NextResponse } from "next/server";
import { hashPassword } from "@/lib/auth/password";
import { consumePasswordResetTokenAsync } from "@/lib/auth/async-password-reset";
import { consumeAuthRateLimitAsync } from "@/lib/auth/async-rate-limit";
import { getAuthRateLimitKey, rateLimitResponse } from "@/lib/auth/rate-limit";
import { badRequest } from "@/lib/http";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const limit = await consumeAuthRateLimitAsync(
    getAuthRateLimitKey(request, "password-reset-submit"),
    8,
    60 * 60 * 1000
  );
  if (!limit.allowed) return rateLimitResponse(limit.retryAfterSeconds);

  const body = (await request.json().catch(() => null)) as
    | Record<string, unknown>
    | null;
  if (!body || Array.isArray(body)) return badRequest("A valid JSON body is required.");

  const token = typeof body.token === "string" ? body.token.trim() : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (!token || token.length > 256) {
    return badRequest("This password reset link is invalid or has expired.");
  }
  if (password.length < 12 || password.length > 128) {
    return badRequest("Password must be between 12 and 128 characters.");
  }

  const updated = await consumePasswordResetTokenAsync(token, hashPassword(password));
  if (!updated) {
    return badRequest("This password reset link is invalid or has expired.");
  }

  return NextResponse.json({
    reset: true,
    message: "Your password has been changed. Please sign in again.",
  });
}
