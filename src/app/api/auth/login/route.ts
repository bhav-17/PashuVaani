import { NextResponse } from "next/server";
import { findUserForLogin } from "@/lib/auth/accounts";
import { verifyPassword } from "@/lib/auth/password";
import { createUserSession } from "@/lib/auth/session";
import { badRequest, serverError } from "@/lib/http";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as
      | Record<string, unknown>
      | null;
    if (!body || Array.isArray(body)) return badRequest("A valid JSON body is required.");

    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";
    if (!email || !password || email.length > 254 || password.length > 128) {
      return badRequest("Email and password are required.");
    }

    const user = findUserForLogin(email);
    const valid = Boolean(user?.passwordHash && verifyPassword(password, user.passwordHash));
    if (!user || !valid) {
      return NextResponse.json(
        { error: "Email or password is incorrect." },
        { status: 401 }
      );
    }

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
