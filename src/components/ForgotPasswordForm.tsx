"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";

export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setMessage(null);
    setSubmitting(true);
    try {
      const response = await fetch("/api/auth/password-reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const result = (await response.json().catch(() => ({}))) as { message?: string; error?: string };
      if (!response.ok) {
        setError(result.error ?? "Could not request a password reset.");
        return;
      }
      setMessage(result.message ?? "If a verified account exists, reset instructions have been sent.");
    } catch {
      setError("Unable to connect. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-[calc(100dvh-160px)] max-w-lg items-center px-4 py-12">
      <section className="w-full rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface)] p-6 shadow-sm sm:p-9">
        <p className="meta-label">PashuVaani · Account security</p>
        <h1 className="display-page mt-3">Reset your password</h1>
        <p className="mt-2 text-sm leading-relaxed text-[var(--ink-secondary)]">
          Enter your account email. If it belongs to a verified account, we will send a one-time reset link.
        </p>
        <form onSubmit={submit} className="mt-8 space-y-4">
          <label className="block space-y-1.5">
            <span className="text-sm font-medium">Email address</span>
            <input type="email" autoComplete="email" required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} className="h-11 w-full rounded-lg border border-[var(--border-control)] bg-[var(--bg-page)] px-3 text-sm outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/15" />
          </label>
          {error && <p role="alert" className="rounded-lg border border-red-300/60 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
          {message && <p role="status" className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-page)] px-3 py-3 text-sm text-[var(--ink-secondary)]">{message}</p>}
          <button type="submit" disabled={submitting} className="pv-btn-primary flex h-12 w-full items-center justify-center disabled:cursor-not-allowed disabled:opacity-60">
            {submitting ? "Sending…" : "Send reset link"}
          </button>
        </form>
        <Link href="/login" className="mt-6 inline-flex text-sm font-semibold text-[var(--accent)] underline-offset-4 hover:underline">Back to sign in</Link>
      </section>
    </main>
  );
}
