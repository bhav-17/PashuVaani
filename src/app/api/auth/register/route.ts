import { badRequest, conflict, created, serverError } from "@/lib/http";
import { getDb } from "@/lib/db";
import { createAccount } from "@/lib/auth/accounts";
import { hashPassword } from "@/lib/auth/password";
import { createUserSession } from "@/lib/auth/session";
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

    const account = createAccount({
      name,
      email,
      passwordHash: hashPassword(password),
      farmName,
      location,
    });
    if (!account) return conflict("An account with this email already exists.");

    await createUserSession(account.user.id, request.headers.get("user-agent"));
    return created({ user: account.user, farm: account.farm });
  } catch (error) {
    return serverError(error, "Could not create your account.");
  }
}
