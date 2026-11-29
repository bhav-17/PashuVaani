"use client";

import { useEffect, useState } from "react";
import { Check, RefreshCw } from "lucide-react";
import { LANGUAGE_LIST } from "@/lib/languages";
import type { FarmSettings, LanguageCode } from "@/types/animal";

interface HealthStatus {
  status: string;
  database: string;
  animalsCount: number;
  aiMode: string;
}

interface ProviderCheck {
  configured: boolean;
  status:
    | "connected"
    | "quota_exceeded"
    | "invalid_key"
    | "not_configured"
    | "error";
  model: string;
  message: string;
}

interface DiagnosticsReport {
  sqlite: { status: string; animalsCount: number };
  configuredMode: string;
  effectiveEngine: string;
  speechEngine?: string;
  googleSpeech?: ProviderCheck;
  openai: ProviderCheck;
  gemini: ProviderCheck;
}

function statusDotClass(status: ProviderCheck["status"]): string {
  switch (status) {
    case "connected":
      return "bg-[var(--positive)]";
    case "not_configured":
      return "bg-[var(--ink-muted)]";
    default:
      return "bg-[var(--negative)]";
  }
}

function statusTextClass(status: ProviderCheck["status"]): string {
  switch (status) {
    case "connected":
      return "text-[var(--positive)]";
    case "not_configured":
      return "text-[var(--ink-muted)]";
    default:
      return "text-[var(--negative)]";
  }
}

function statusLabel(status: ProviderCheck["status"]): string {
  switch (status) {
    case "connected":
      return "Connected";
    case "quota_exceeded":
      return "Quota / billing";
    case "invalid_key":
      return "Key issue";
    case "not_configured":
      return "Not set";
    default:
      return "Unavailable";
  }
}

export default function SettingsPage() {
  const [farmName, setFarmName] = useState("");
  const [farmerName, setFarmerName] = useState("");
  const [villageLocation, setVillageLocation] = useState("");
  const [defaultLanguage, setDefaultLanguage] = useState<LanguageCode>("en");
  const [speechEnabled, setSpeechEnabled] = useState(true);
  const [status, setStatus] = useState<HealthStatus | null>(null);
  const [diagnostics, setDiagnostics] = useState<DiagnosticsReport | null>(
    null
  );
  const [testingDiag, setTestingDiag] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch("/api/settings", { cache: "no-store" }),
      fetch("/api/health", { cache: "no-store" }),
    ])
      .then(async ([setRes, healthRes]) => {
        if (!active) return;
        if (setRes.ok) {
          const s = (await setRes.json()) as FarmSettings;
          setFarmName(s.farmName);
          setFarmerName(s.farmerName);
          setVillageLocation(s.villageLocation);
          setDefaultLanguage(s.defaultLanguage);
          setSpeechEnabled(s.speechEnabled);
        }
        if (healthRes.ok) {
          setStatus((await healthRes.json()) as HealthStatus);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const runDiagnostics = async () => {
    setTestingDiag(true);
    try {
      const res = await fetch("/api/health/diagnostics", { cache: "no-store" });
      if (res.ok) {
        setDiagnostics((await res.json()) as DiagnosticsReport);
      }
    } finally {
      setTestingDiag(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSavedNotice(false);
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          farmName,
          farmerName,
          villageLocation,
          defaultLanguage,
          speechEnabled,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || "Could not update settings.");
      setSavedNotice(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="page-enter mx-auto max-w-[1040px] px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
      <header className="border-b border-[var(--border-hairline)] pb-6">
        <p className="meta-label">Profile &amp; preferences</p>
        <h1 className="display-page mt-1">Homestead settings</h1>
        <p className="mt-2 max-w-xl text-sm leading-relaxed text-[var(--ink-secondary)]">
          Set your farm details, location, and default voice language. All
          records stay stored locally on your device.
        </p>
      </header>

      {loading ? (
        <div className="h-80 rounded-2xl bg-[var(--surface-raised)]" />
      ) : (
        <div className="grid gap-8 lg:grid-cols-12 items-start">
          <form
            onSubmit={handleSave}
            className="lg:col-span-7 pv-card p-6 space-y-6"
          >
            {error && (
              <p
                role="alert"
                className="rounded-lg bg-[var(--negative-soft)] px-4 py-3 text-xs text-[var(--negative)]"
              >
                {error}
              </p>
            )}
            {savedNotice && (
              <p
                role="status"
                className="inline-flex items-center gap-2 rounded-lg bg-[var(--positive-soft)] px-3 py-2 text-xs font-medium text-[var(--positive)]"
              >
                <Check className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                <span>Farm profile saved</span>
              </p>
            )}

            <div>
              <label
                htmlFor="farm-name"
                className="block text-xs font-medium text-[var(--ink-secondary)] mb-1"
              >
                Farm / homestead name *
              </label>
              <input
                id="farm-name"
                name="farmName"
                required
                value={farmName}
                onChange={(e) => setFarmName(e.target.value)}
                className="pv-input"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="farmer-name"
                  className="block text-xs font-medium text-[var(--ink-secondary)] mb-1"
                >
                  Caretaker name *
                </label>
                <input
                  id="farmer-name"
                  name="farmerName"
                  autoComplete="name"
                  required
                  value={farmerName}
                  onChange={(e) => setFarmerName(e.target.value)}
                  className="pv-input"
                />
              </div>

              <div>
                <label
                  htmlFor="village-location"
                  className="block text-xs font-medium text-[var(--ink-secondary)] mb-1"
                >
                  Village / district
                </label>
                <input
                  id="village-location"
                  name="villageLocation"
                  value={villageLocation}
                  onChange={(e) => setVillageLocation(e.target.value)}
                  placeholder="Anand, Gujarat"
                  className="pv-input"
                />
              </div>
            </div>

            <div className="border-t border-[var(--border-hairline)] pt-5 space-y-4">
              <div>
                <p className="text-xs font-medium text-[var(--ink-secondary)] mb-2">
                  Default voice language (9 Indian languages)
                </p>
                <div
                  role="group"
                  aria-label="Default voice language"
                  className="flex flex-wrap gap-2"
                >
                  {LANGUAGE_LIST.map((lang) => {
                    const selected = defaultLanguage === lang.code;
                    return (
                      <button
                        key={lang.code}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setDefaultLanguage(lang.code)}
                        className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors duration-150 ${
                          selected
                            ? "bg-[var(--accent)] text-[var(--accent-ink)]"
                            : "border border-[var(--border-control)] bg-[var(--bg-page)] text-[var(--ink-primary)] hover:bg-[var(--surface-raised)]"
                        }`}
                      >
                        <span>{lang.nativeLabel}</span>
                        <span
                          className={`font-mono text-[11px] ${
                            selected
                              ? "text-[var(--accent-ink)]/75"
                              : "text-[var(--ink-muted)]"
                          }`}
                        >
                          {lang.speechLocale}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center gap-3">
                <input
                  id="speech-enabled"
                  name="speechEnabled"
                  type="checkbox"
                  checked={speechEnabled}
                  onChange={(e) => setSpeechEnabled(e.target.checked)}
                  className="h-4 w-4 accent-[var(--accent)]"
                />
                <label
                  htmlFor="speech-enabled"
                  className="cursor-pointer text-sm text-[var(--ink-primary)]"
                >
                  Read assistant replies aloud using browser speech synthesis
                </label>
              </div>
            </div>

            <div className="pt-2">
              <button type="submit" disabled={saving} className="pv-btn-primary">
                {saving ? "Saving" : "Save profile"}
              </button>
            </div>
          </form>

          {/* Local System Status & Diagnostics */}
          <aside className="lg:col-span-5 pv-card p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="meta-label">System health</p>
                <h2 className="section-heading mt-1">Assistant status</h2>
              </div>
              <button
                type="button"
                disabled={testingDiag}
                onClick={() => void runDiagnostics()}
                className="pv-btn-secondary h-9 px-3 text-xs"
              >
                <RefreshCw
                  className={`h-4 w-4 text-[var(--ink-muted)] ${testingDiag ? "animate-spin" : ""}`}
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                <span>{testingDiag ? "Testing" : "Test live"}</span>
              </button>
            </div>

            <dl className="divide-y divide-[var(--border-hairline)] text-sm">
              <div className="flex items-center justify-between py-3">
                <dt className="text-[var(--ink-muted)]">Storage engine</dt>
                <dd className="font-medium text-[var(--ink-primary)]">
                  Local SQLite
                </dd>
              </div>
              <div className="flex items-center justify-between py-3">
                <dt className="text-[var(--ink-muted)]">Registered herd</dt>
                <dd className="font-mono font-medium text-[var(--ink-primary)] tabular-nums">
                  {status?.animalsCount ?? 0} animals
                </dd>
              </div>
              <div className="flex items-center justify-between py-3">
                <dt className="text-[var(--ink-muted)]">Active engine</dt>
                <dd className="font-medium text-[var(--ink-primary)] text-right">
                  {diagnostics
                    ? diagnostics.effectiveEngine
                    : status?.aiMode === "local-nlu"
                      ? "Offline local NLU"
                      : `${status?.aiMode?.toUpperCase()} (untested)`}
                </dd>
              </div>
            </dl>

            {diagnostics && (
              <div className="space-y-3 border-t border-[var(--border-hairline)] pt-4 text-xs">
                {[
                  {
                    title: `OpenAI (${diagnostics.openai.model})`,
                    check: diagnostics.openai,
                  },
                  {
                    title: `Gemini (${diagnostics.gemini.model})`,
                    check: diagnostics.gemini,
                  },
                  ...(diagnostics.googleSpeech
                    ? [
                        {
                          title: "Google Cloud Speech-to-Text",
                          check: diagnostics.googleSpeech,
                        },
                      ]
                    : []),
                ].map(({ title, check }) => (
                  <div
                    key={title}
                    className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-page)] p-3 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-[var(--ink-primary)]">
                        {title}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1.5 font-medium ${statusTextClass(check.status)}`}
                      >
                        <span
                          aria-hidden="true"
                          className={`h-1.5 w-1.5 rounded-full ${statusDotClass(check.status)}`}
                        />
                        {statusLabel(check.status)}
                      </span>
                    </div>
                    <p className="text-[var(--ink-secondary)] leading-relaxed">
                      {check.message}
                    </p>
                  </div>
                ))}
              </div>
            )}

            <p className="text-xs leading-relaxed text-[var(--ink-secondary)]">
              Run <strong className="font-medium text-[var(--ink-primary)]">Test live</strong>{" "}
              anytime to verify your{" "}
              <code className="rounded bg-[var(--surface-raised)] px-1.5 py-0.5 font-mono text-[var(--ink-primary)]">
                .env.local
              </code>{" "}
              API keys. If a cloud provider is unavailable or over quota,
              PashuVaani falls back automatically to offline bilingual parsing.
            </p>
          </aside>
        </div>
      )}
    </div>
  );
}
