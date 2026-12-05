import { badRequest, ok, serverError } from "@/lib/http";
import { consumeEmailVerificationTokenAsync } from "@/lib/auth/async-email-verification";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as
      | Record<string, unknown>
      | null;
    const token = typeof body?.token === "string" ? body.token.trim() : "";

    if (!token || token.length > 256) {
      return badRequest("This verification link is invalid or has expired.");
    }

    const verified = await consumeEmailVerificationTokenAsync(token);
    if (!verified) {
      return badRequest("This verification link is invalid or has expired.");
    }

    return ok({ verified: true, message: "Your email address has been verified." });
  } catch (error) {
    return serverError(error, "Could not verify your email address.");
  }
}
