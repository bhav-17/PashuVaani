"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";

export function PasswordResetForm({ token }: { token: string }) {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!token) {
      setError("This password reset link is missing or invalid.");
      return;
    }
    if (password !== confirmPassword) {
      setError("The passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      const result = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setError(result.error ?? "This password reset link is invalid or has expired.");
        return;
      }
      setSuccess(true);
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
        <h1 className="display-page mt-3">Choose a new password</h1>
        <p className="mt-2 text-sm leading-relaxed text-[var(--ink-secondary)]">
          Use a new passphrase of at least 12 characters. Changing your password signs out other sessions.
        </p>

        {success ? (
          <div role="status" className="mt-8 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-page)] p-5">
            <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">Your password has been changed. Sign in with your new password.</p>
            <Link href="/login" className="pv-btn-primary mt-5 flex h-12 w-full items-center justify-center">Continue to sign in</Link>
          </div>
        ) : (
          <form onSubmit={submit} className="mt-8 space-y-4">
            <label className="block space-y-1.5">
              <span className="text-sm font-medium">New password</span>
              <input type="password" autoComplete="new-password" minLength={12} maxLength={128} required value={password} onChange={(event) => setPassword(event.target.value)} className="h-11 w-full rounded-lg border border-[var(--border-control)] bg-[var(--bg-page)] px-3 text-sm outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/15" />
            </label>
            <label className="block space-y-1.5">
              <span className="text-sm font-medium">Confirm new password</span>
              <input type="password" autoComplete="new-password" minLength={12} maxLength={128} required value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} className="h-11 w-full rounded-lg border border-[var(--border-control)] bg-[var(--bg-page)] px-3 text-sm outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/15" />
            </label>
            {error && <p role="alert" className="rounded-lg border border-red-300/60 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
            <button type="submit" disabled={submitting || !token} className="pv-btn-primary flex h-12 w-full items-center justify-center disabled:cursor-not-allowed disabled:opacity-60">
              {submitting ? "Saving…" : "Update password"}
            </button>
          </form>
        )}
      </section>
    </main>
  );
}
