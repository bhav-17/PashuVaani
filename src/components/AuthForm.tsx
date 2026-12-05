"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

type AuthMode = "login" | "register";

export function AuthForm({ mode }: { mode: AuthMode }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [farmName, setFarmName] = useState("");
  const [location, setLocation] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [verificationSent, setVerificationSent] = useState(false);
  const [needsVerification, setNeedsVerification] = useState(false);
  const [resendMessage, setResendMessage] = useState<string | null>(null);
  const [resending, setResending] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const isRegister = mode === "register";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const response = await fetch(`/api/auth/${isRegister ? "register" : "login"}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(isRegister ? { name, farmName, location } : {}),
          email,
          password,
        }),
      });
      const result = (await response.json().catch(() => ({}))) as {
        error?: string;
        verificationRequired?: boolean;
        message?: string;
      };

      if (!response.ok) {
        setNeedsVerification(Boolean(result.verificationRequired));
        setError(result.error ?? "We couldn't complete that request. Please try again.");
        return;
      }

      if (isRegister && result.verificationRequired) {
        setVerificationSent(true);
        return;
      }

      router.replace("/");
      router.refresh();
    } catch {
      setError("Unable to connect. Check your internet connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function resendVerification() {
    setResending(true);
    setResendMessage(null);
    try {
      const response = await fetch("/api/auth/resend-verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const result = (await response.json().catch(() => ({}))) as { message?: string; error?: string };
      setResendMessage(response.ok
        ? result.message ?? "If an unverified account exists, a new email has been sent."
        : result.error ?? "Could not send a verification email. Try again later.");
    } catch {
      setResendMessage("Unable to connect. Please try again.");
    } finally {
      setResending(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-[calc(100dvh-160px)] max-w-lg items-center px-4 py-12">
      <section className="w-full rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface)] p-6 shadow-sm sm:p-9">
        <p className="meta-label">PashuVaani · Your farm, your records</p>
        <h1 className="display-page mt-3">{isRegister ? "Start your farm ledger" : "Welcome back"}</h1>
        <p className="mt-2 text-sm leading-relaxed text-[var(--ink-secondary)]">
          {isRegister
            ? "Create your farmer account and set up your first farm."
            : "Sign in to continue managing your animals and daily records."}
        </p>

        {verificationSent ? (
          <div role="status" className="mt-8 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-page)] p-5">
            <h2 className="text-base font-semibold">Check your inbox</h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--ink-secondary)]">
              We sent a verification link to <strong>{email}</strong>. Open it to activate your account, then sign in.
            </p>
            <p className="mt-3 text-xs text-[var(--ink-muted)]">The link expires after 24 hours and can only be used once.</p>
            <Link href="/login" className="mt-5 inline-flex text-sm font-semibold text-[var(--accent)] underline-offset-4 hover:underline">
              Go to sign in
            </Link>
          </div>
        ) : (
        <form onSubmit={submit} className="mt-8 space-y-4">
          {isRegister && (
            <>
              <Field label="Your name" value={name} onChange={setName} autoComplete="name" required />
              <Field label="Farm name" value={farmName} onChange={setFarmName} autoComplete="organization" placeholder="e.g. Green Valley Dairy" />
              <Field label="Village or location" value={location} onChange={setLocation} autoComplete="address-level2" placeholder="Optional" />
            </>
          )}
          <Field label="Email address" type="email" value={email} onChange={setEmail} autoComplete="email" required />
          <Field label="Password" type="password" value={password} onChange={setPassword} autoComplete={isRegister ? "new-password" : "current-password"} minLength={isRegister ? 12 : undefined} required />
          {isRegister && (
            <p className="-mt-2 text-xs text-[var(--ink-muted)]">
              Use at least 12 characters. A longer passphrase is easier to remember.
            </p>
          )}

          {error && (
            <p role="alert" className="rounded-lg border border-red-300/60 bg-red-50 px-3 py-2 text-sm text-red-800">
              {error}
            </p>
          )}

          {needsVerification && !isRegister && (
            <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-page)] p-3">
              <button type="button" onClick={resendVerification} disabled={resending || !email.trim()} className="text-sm font-semibold text-[var(--accent)] underline-offset-4 hover:underline disabled:opacity-60">
                {resending ? "Sending…" : "Resend verification email"}
              </button>
              {resendMessage && <p role="status" className="mt-2 text-xs text-[var(--ink-secondary)]">{resendMessage}</p>}
            </div>
          )}

          <button type="submit" disabled={submitting} className="pv-btn-primary mt-2 flex h-12 w-full items-center justify-center disabled:cursor-not-allowed disabled:opacity-60">
            {submitting
              ? "Please wait…"
              : isRegister
                ? "Create farmer account"
                : "Sign in"}
          </button>
        </form>
        )}

        {!isRegister && (
          <div className="mt-4 text-right">
            <Link href="/forgot-password" className="text-sm font-semibold text-[var(--accent)] underline-offset-4 hover:underline">
              Forgot your password?
            </Link>
          </div>
        )}

        <p className="mt-6 text-center text-sm text-[var(--ink-secondary)]">
          {isRegister ? "Already have an account?" : "New to PashuVaani?"}{" "}
          <Link
            href={isRegister ? "/login" : "/register"}
            className="font-semibold text-[var(--accent)] underline-offset-4 hover:underline"
          >
            {isRegister ? "Sign in" : "Create an account"}
          </Link>
        </p>
      </section>
    </main>
  );
}

function Field({
  label,
  value,
  onChange,
  type = "text",
  autoComplete,
  placeholder,
  minLength,
  required = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  autoComplete?: string;
  placeholder?: string;
  minLength?: number;
  required?: boolean;
}) {
  const id = label.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return (
    <label htmlFor={id} className="block space-y-1.5">
      <span className="text-sm font-medium">{label}</span>
      <input
        id={id}
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        autoComplete={autoComplete}
        placeholder={placeholder}
        minLength={minLength}
        required={required}
        className="h-11 w-full rounded-lg border border-[var(--border-control)] bg-[var(--bg-page)] px-3 text-sm outline-none transition focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/15"
      />
    </label>
  );
}
