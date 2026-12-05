"use client";

import Link from "next/link";
import { useState } from "react";

export function VerifyEmailForm({ token }: { token: string }) {
  const [status, setStatus] = useState<"ready" | "loading" | "success" | "error">(
    token ? "ready" : "error"
  );
  const [message, setMessage] = useState(
    token ? "" : "This verification link is missing or invalid."
  );

  async function verify() {
    if (!token || status === "loading") return;
    setStatus("loading");
    setMessage("");

    try {
      const response = await fetch("/api/auth/verify-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const result = (await response.json().catch(() => ({}))) as {
        message?: string;
        error?: string;
      };

      if (!response.ok) {
        setStatus("error");
        setMessage(result.error ?? "This verification link is invalid or has expired.");
        return;
      }

      setStatus("success");
      setMessage(result.message ?? "Your email address has been verified.");
    } catch {
      setStatus("error");
      setMessage("Unable to connect. Please try again.");
    }
  }

  return (
    <main className="mx-auto flex min-h-[calc(100dvh-160px)] max-w-lg items-center px-4 py-12">
      <section className="w-full rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface)] p-6 shadow-sm sm:p-9">
        <p className="meta-label">PashuVaani · Account security</p>
        <h1 className="display-page mt-3">Verify your email</h1>
        <p className="mt-2 text-sm leading-relaxed text-[var(--ink-secondary)]">
          Confirm that this email address belongs to you before signing in.
        </p>

        {message && (
          <p
            role={status === "error" ? "alert" : "status"}
            className={`mt-6 rounded-lg border px-3 py-3 text-sm ${
              status === "success"
                ? "border-emerald-300/60 bg-emerald-50 text-emerald-900"
                : "border-red-300/60 bg-red-50 text-red-800"
            }`}
          >
            {message}
          </p>
        )}

        {status === "ready" || status === "loading" ? (
          <button
            type="button"
            onClick={verify}
            disabled={status === "loading"}
            className="pv-btn-primary mt-6 flex h-12 w-full items-center justify-center disabled:cursor-not-allowed disabled:opacity-60"
          >
            {status === "loading" ? "Verifying…" : "Confirm email address"}
          </button>
        ) : null}

        {status === "success" && (
          <Link href="/login" className="pv-btn-primary mt-6 flex h-12 w-full items-center justify-center">
            Continue to sign in
          </Link>
        )}

        {status === "error" && (
          <Link href="/login" className="mt-6 inline-flex text-sm font-semibold text-[var(--accent)] underline-offset-4 hover:underline">
            Back to sign in
          </Link>
        )}
      </section>
    </main>
  );
}
