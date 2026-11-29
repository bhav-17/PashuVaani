"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Check,
  Mic,
  Pencil,
  Printer,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { EditAnimalDialog } from "@/components/EditAnimalDialog";
import { MilkDuplicateDialog } from "@/components/MilkDuplicateDialog";
import { MilkTrendChart } from "@/components/MilkTrendChart";
import { VoiceAssistantPanel } from "@/components/VoiceAssistantPanel";
import { formatAgeLabel, getAnimalPhotoUrl } from "@/lib/animal-media";
import {
  formatLongDate,
  formatRelativeDay,
  formatShortDate,
  getTodayISO,
} from "@/lib/dates";
import { formatLitres } from "@/lib/format";
import {
  HEALTH_CATEGORIES,
  REMINDER_CATEGORIES,
  type AnimalProfileData,
  type HealthCategory,
  type MilkRecord,
  type ReminderCategory,
} from "@/types/animal";

type ProfileTab = "journal" | "health" | "milk" | "care" | "voice";

const TAB_ORDER: ProfileTab[] = ["journal", "health", "milk", "care", "voice"];

export default function AnimalProfilePage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [data, setData] = useState<AnimalProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFoundErr, setNotFoundErr] = useState(false);
  const [activeTab, setActiveTab] = useState<ProfileTab>("journal");
  const tabRefs = useRef<Record<ProfileTab, HTMLButtonElement | null>>({
    journal: null,
    health: null,
    milk: null,
    care: null,
    voice: null,
  });

  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Health quick-entry state
  const [healthDate, setHealthDate] = useState(getTodayISO());
  const [healthCategory, setHealthCategory] =
    useState<HealthCategory>("General Observation");
  const [healthTitle, setHealthTitle] = useState("");
  const [healthDesc, setHealthDesc] = useState("");
  const [healthSaving, setHealthSaving] = useState(false);
  const [healthError, setHealthError] = useState<string | null>(null);

  // Milk quick-entry state
  const [milkDate, setMilkDate] = useState(getTodayISO());
  const [milkLitres, setMilkLitres] = useState("");
  const [milkNotes, setMilkNotes] = useState("");
  const [milkSaving, setMilkSaving] = useState(false);
  const [milkError, setMilkError] = useState<string | null>(null);
  const [duplicateMilk, setDuplicateMilk] = useState<MilkRecord | null>(null);

  // Reminder quick-entry state
  const [remTitle, setRemTitle] = useState("");
  const [remCategory, setRemCategory] =
    useState<ReminderCategory>("General Care");
  const [remDue, setRemDue] = useState(getTodayISO());
  const [remNotes, setRemNotes] = useState("");
  const [remSaving, setRemSaving] = useState(false);

  const loadProfile = useCallback(async () => {
    if (!params?.id) return;
    try {
      const res = await fetch(`/api/animals/${params.id}`, {
        cache: "no-store",
      });
      if (res.status === 404) {
        setNotFoundErr(true);
        return;
      }
      if (!res.ok) throw new Error("Failed to load profile");
      const json = (await res.json()) as AnimalProfileData;
      setData(json);
    } finally {
      setLoading(false);
    }
  }, [params?.id]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  const handleTabKeyDown = (e: React.KeyboardEvent, current: ProfileTab) => {
    const idx = TAB_ORDER.indexOf(current);
    let nextIdx: number | null = null;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % TAB_ORDER.length;
    else if (e.key === "ArrowLeft")
      nextIdx = (idx - 1 + TAB_ORDER.length) % TAB_ORDER.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = TAB_ORDER.length - 1;

    if (nextIdx !== null) {
      e.preventDefault();
      const nextTab = TAB_ORDER[nextIdx];
      setActiveTab(nextTab);
      tabRefs.current[nextTab]?.focus();
    }
  };

  const handleAddHealth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data) return;
    setHealthSaving(true);
    setHealthError(null);
    try {
      const res = await fetch(`/api/animals/${data.animal.id}/health`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recordDate: healthDate,
          category: healthCategory,
          title: healthTitle.trim() || healthDesc.trim().slice(0, 72),
          description: healthDesc.trim(),
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || "Could not save health note.");
      setHealthTitle("");
      setHealthDesc("");
      await loadProfile();
    } catch (err) {
      setHealthError(err instanceof Error ? err.message : "Save failed.");
    } finally {
      setHealthSaving(false);
    }
  };

  const submitMilk = async (replaceExisting = false) => {
    if (!data) return;
    setMilkSaving(true);
    setMilkError(null);
    try {
      const res = await fetch(`/api/animals/${data.animal.id}/milk`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recordDate: milkDate,
          quantityLitres: Number(milkLitres),
          notes: milkNotes.trim() || null,
          replaceExisting,
        }),
      });
      const json = (await res.json()) as {
        error?: string;
        existingRecord?: MilkRecord;
      };
      if (res.status === 409 && json.existingRecord) {
        setDuplicateMilk(json.existingRecord);
        return;
      }
      if (!res.ok) throw new Error(json.error || "Could not log milk.");
      setDuplicateMilk(null);
      setMilkLitres("");
      setMilkNotes("");
      await loadProfile();
    } catch (err) {
      setMilkError(err instanceof Error ? err.message : "Could not save.");
    } finally {
      setMilkSaving(false);
    }
  };

  const handleAddReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data || !remTitle.trim()) return;
    setRemSaving(true);
    try {
      const res = await fetch("/api/reminders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          animalId: data.animal.id,
          title: remTitle.trim(),
          category: remCategory,
          dueDate: remDue,
          notes: remNotes.trim() || null,
        }),
      });
      if (res.ok) {
        setRemTitle("");
        setRemNotes("");
        await loadProfile();
      }
    } finally {
      setRemSaving(false);
    }
  };

  const toggleReminderStatus = async (
    id: number,
    current: "pending" | "completed"
  ) => {
    await fetch(`/api/reminders/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        status: current === "pending" ? "completed" : "pending",
      }),
    });
    await loadProfile();
  };

  const handleDeleteAnimal = async () => {
    if (!data) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/animals/${data.animal.id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        router.push("/animals");
      }
    } finally {
      setDeleting(false);
      setDeleteOpen(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-[1320px] px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        <div className="h-80 rounded-2xl bg-[var(--surface-raised)]" />
        <div className="h-96 rounded-2xl bg-[var(--surface-raised)]" />
      </div>
    );
  }

  if (notFoundErr || !data) {
    return (
      <div className="mx-auto max-w-xl px-6 py-20 text-center">
        <h1 className="display-page">Animal not found</h1>
        <p className="mt-2 text-sm text-[var(--ink-secondary)]">
          This profile may have been removed from your farm ledger.
        </p>
        <Link href="/animals" className="pv-btn-primary mt-6">
          Return to herd directory
        </Link>
      </div>
    );
  }

  const { animal, stats } = data;
  const today = getTodayISO();

  const tabs: Array<[ProfileTab, string, number | null]> = [
    ["journal", "Care journal", data.timeline.length],
    ["health", "Health", data.healthRecords.length],
    ["milk", "Milk history", data.milkRecords.length],
    ["care", "Reminders", data.reminders.length],
    ["voice", "Voice assistant", null],
  ];

  return (
    <div className="page-enter mx-auto max-w-[1320px] px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
      {/* Top Action Strip */}
      <div className="print:hidden flex flex-wrap items-center justify-between gap-4">
        <Link
          href="/animals"
          className="inline-flex items-center gap-2 text-xs font-medium text-[var(--ink-muted)] transition-colors duration-150 hover:text-[var(--ink-primary)]"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
          <span>All animals</span>
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="pv-btn-secondary h-9 px-3 text-xs"
          >
            <Printer className="h-4 w-4 text-[var(--ink-muted)]" strokeWidth={1.5} aria-hidden="true" />
            <span>Print vet summary</span>
          </button>

          <button
            type="button"
            onClick={() => setEditOpen(true)}
            className="pv-btn-secondary h-9 px-3 text-xs"
          >
            <Pencil className="h-4 w-4 text-[var(--ink-muted)]" strokeWidth={1.5} aria-hidden="true" />
            <span>Edit profile</span>
          </button>

          <button
            type="button"
            onClick={() => setDeleteOpen(true)}
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-[var(--border-control)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--ink-secondary)] transition-colors duration-150 hover:border-[var(--negative)] hover:text-[var(--negative)]"
          >
            <Trash2 className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            <span>Remove</span>
          </button>
        </div>
      </div>

      {/* Photographic Profile Header */}
      <section className="grid gap-8 lg:grid-cols-12 items-center">
        <div className="lg:col-span-5">
          <div className="pv-card overflow-hidden">
            <div className="aspect-[4/3] w-full overflow-hidden bg-[var(--surface-raised)]">
              <img
                src={getAnimalPhotoUrl(animal.photoUrl, animal.species)}
                alt={`${animal.name}, ${animal.breed || animal.species}`}
                fetchPriority="high"
                className="h-full w-full object-cover"
              />
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 space-y-6">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <span className="tag-stamp">{animal.tagNumber}</span>
              <span className="text-xs text-[var(--ink-muted)]">
                {animal.breed || animal.species} · {animal.species} ·{" "}
                {animal.gender}
              </span>
            </div>

            <h1 className="display-hero mt-3">{animal.name}</h1>

            {animal.notes && (
              <p className="mt-3 max-w-xl text-sm leading-relaxed text-[var(--ink-secondary)]">
                {animal.notes}
              </p>
            )}
          </div>

          {/* Vital Stats Strip */}
          <dl className="grid grid-cols-2 sm:grid-cols-4 gap-5 border-y border-[var(--border-hairline)] py-5">
            <div>
              <dt className="meta-label">Age</dt>
              <dd className="mt-1 text-2xl font-medium leading-tight text-[var(--ink-primary)] tabular-nums">
                {formatAgeLabel(animal.ageMonths)}
              </dd>
            </div>
            <div>
              <dt className="meta-label">Weight</dt>
              <dd className="mt-1 text-2xl font-medium leading-tight text-[var(--ink-primary)] tabular-nums">
                {animal.weightKg ? `${animal.weightKg} kg` : "—"}
              </dd>
            </div>
            <div>
              <dt className="meta-label">Daily average</dt>
              <dd className="mt-1 text-2xl font-medium leading-tight text-[var(--ink-primary)] tabular-nums">
                {stats.averageMilkLitres !== null
                  ? `${formatLitres(stats.averageMilkLitres)} L`
                  : "—"}
              </dd>
              <dd className="mt-0.5 text-xs text-[var(--ink-muted)] tabular-nums">
                {stats.recordedMilkDays > 0
                  ? `${stats.recordedMilkDays} recorded ${stats.recordedMilkDays === 1 ? "day" : "days"}`
                  : "No entries yet"}
              </dd>
            </div>
            <div>
              <dt className="meta-label">Care tasks</dt>
              <dd
                className={`mt-1 text-2xl font-medium leading-tight tabular-nums ${
                  stats.overdueReminders > 0
                    ? "text-[var(--negative)]"
                    : "text-[var(--ink-primary)]"
                }`}
              >
                {stats.pendingReminders}
              </dd>
              <dd className="mt-0.5 text-xs text-[var(--ink-muted)] tabular-nums">
                {stats.overdueReminders > 0
                  ? `${stats.overdueReminders} overdue`
                  : "Pending"}
              </dd>
            </div>
          </dl>

          {/* One primary action + one secondary action */}
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => setActiveTab("voice")}
              className="pv-btn-primary h-11 px-5"
            >
              <Mic className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              <span>Speak about {animal.name}</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("milk")}
              className="pv-btn-secondary h-11 px-5"
            >
              Record milk
            </button>
          </div>
        </div>
      </section>

      {/* Accessible Profile Tabs with Arrow-Key Navigation */}
      <div
        role="tablist"
        aria-label={`${animal.name} profile sections`}
        className="flex gap-1 overflow-x-auto border-b border-[var(--border-hairline)]"
      >
        {tabs.map(([id, label, count]) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              ref={(el) => {
                tabRefs.current[id] = el;
              }}
              id={`tab-${id}`}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls={`panel-${id}`}
              tabIndex={active ? 0 : -1}
              onClick={() => setActiveTab(id)}
              onKeyDown={(e) => handleTabKeyDown(e, id)}
              className={`relative inline-flex items-center gap-2 whitespace-nowrap px-4 py-3 text-sm transition-colors duration-150 ${
                active
                  ? "font-medium text-[var(--ink-primary)]"
                  : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
              }`}
            >
              <span>{label}</span>
              {count !== null && (
                <span className="font-mono text-xs text-[var(--ink-muted)] tabular-nums">
                  {count}
                </span>
              )}
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 h-0.5 bg-[var(--accent)]"
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Tab Panels */}
      {activeTab === "journal" && (
        <section
          id="panel-journal"
          role="tabpanel"
          aria-labelledby="tab-journal"
          className="max-w-4xl"
        >
          {data.timeline.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--border-control)] bg-[var(--surface)] p-8">
              <p className="text-lg font-medium text-[var(--ink-primary)]">
                {animal.name}&apos;s care journal is ready
              </p>
              <p className="mt-2 text-sm text-[var(--ink-secondary)]">
                Every milk entry, health observation, and care task for{" "}
                {animal.name} appears here in chronological order.
              </p>
            </div>
          ) : (
            <ol className="relative border-l border-[var(--border-hairline)] pl-6 space-y-6 ml-2">
              {data.timeline.map((ev) => (
                <li key={ev.id} className="relative">
                  <span
                    aria-hidden="true"
                    className={`absolute -left-[29px] top-1.5 h-2.5 w-2.5 rounded-full ring-4 ring-[var(--bg-page)] ${
                      ev.isSerious
                        ? "bg-[var(--negative)]"
                        : ev.type === "milk"
                          ? "bg-[var(--positive)]"
                          : ev.type === "reminder_completed"
                            ? "bg-[var(--accent)]"
                            : "bg-[var(--ink-muted)]"
                    }`}
                  />
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--ink-muted)]">
                    <span className="font-mono font-medium text-[var(--ink-secondary)] tabular-nums">
                      {formatLongDate(ev.date)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{ev.category}</span>
                  </div>
                  <h2 className="mt-1 text-base font-medium text-[var(--ink-primary)]">
                    {ev.title}
                  </h2>
                  {ev.description && ev.description !== ev.title && (
                    <p className="mt-1 text-sm leading-relaxed text-[var(--ink-secondary)]">
                      {ev.description}
                    </p>
                  )}
                </li>
              ))}
            </ol>
          )}
        </section>
      )}

      {activeTab === "health" && (
        <section
          id="panel-health"
          role="tabpanel"
          aria-labelledby="tab-health"
          className="grid gap-8 lg:grid-cols-12 items-start"
        >
          <div className="lg:col-span-7 space-y-4">
            <h2 className="section-heading">Health history</h2>
            {data.healthRecords.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-[var(--border-control)] bg-[var(--surface)] p-6 text-sm text-[var(--ink-secondary)]">
                No health observations logged for {animal.name} yet.
              </p>
            ) : (
              <div className="pv-card divide-y divide-[var(--border-hairline)] px-6">
                {data.healthRecords.map((h) => (
                  <article key={h.id} className="py-5 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-1.5 font-medium text-[var(--ink-secondary)]">
                        <span
                          aria-hidden="true"
                          className={`h-1.5 w-1.5 rounded-full ${
                            h.isSerious
                              ? "bg-[var(--negative)]"
                              : "bg-[var(--ink-muted)]"
                          }`}
                        />
                        <span
                          className={
                            h.isSerious ? "text-[var(--negative)]" : undefined
                          }
                        >
                          {h.category}
                        </span>
                      </span>
                      <span className="font-mono text-[var(--ink-muted)] tabular-nums">
                        {formatLongDate(h.recordDate)}
                      </span>
                    </div>
                    <h3 className="text-base font-medium text-[var(--ink-primary)]">
                      {h.title}
                    </h3>
                    {h.description !== h.title && (
                      <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">
                        {h.description}
                      </p>
                    )}
                    {h.isSerious && (
                      <p className="flex items-start gap-2 rounded-lg bg-[var(--negative-soft)] px-3 py-2 text-xs text-[var(--negative)]">
                        <ShieldAlert
                          className="h-4 w-4 shrink-0 mt-0.5"
                          strokeWidth={1.5}
                          aria-hidden="true"
                        />
                        <span>
                          Consult a qualified local veterinarian for serious or
                          persisting symptoms.
                        </span>
                      </p>
                    )}
                  </article>
                ))}
              </div>
            )}
          </div>

          <form
            onSubmit={handleAddHealth}
            className="lg:col-span-5 pv-card p-6 space-y-4"
          >
            <h3 className="section-heading">Add health entry</h3>
            {healthError && (
              <p role="alert" className="text-xs text-[var(--negative)]">
                {healthError}
              </p>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="profile-health-date"
                  className="block text-xs font-medium text-[var(--ink-secondary)] mb-1"
                >
                  Date
                </label>
                <input
                  id="profile-health-date"
                  type="date"
                  value={healthDate}
                  onChange={(e) => setHealthDate(e.target.value)}
                  className="pv-input tabular-nums"
                />
              </div>
              <div>
                <label
                  htmlFor="profile-health-cat"
                  className="block text-xs font-medium text-[var(--ink-secondary)] mb-1"
                >
                  Category
                </label>
                <select
                  id="profile-health-cat"
                  value={healthCategory}
                  onChange={(e) =>
                    setHealthCategory(e.target.value as HealthCategory)
                  }
                  className="pv-input"
                >
                  {HEALTH_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label
                htmlFor="profile-health-title"
                className="block text-xs font-medium text-[var(--ink-secondary)] mb-1"
              >
                Headline (optional)
              </label>
              <input
                id="profile-health-title"
                value={healthTitle}
                onChange={(e) => setHealthTitle(e.target.value)}
                placeholder="Reduced fodder intake"
                className="pv-input"
              />
            </div>
            <div>
              <label
                htmlFor="profile-health-desc"
                className="block text-xs font-medium text-[var(--ink-secondary)] mb-1"
              >
                Observation notes *
              </label>
              <textarea
                id="profile-health-desc"
                required
                rows={3}
                value={healthDesc}
                onChange={(e) => setHealthDesc(e.target.value)}
                placeholder="Describe symptoms, treatment, or routine check"
                className="pv-input resize-y"
              />
            </div>
            <button
              type="submit"
              disabled={healthSaving}
              className="pv-btn-primary w-full"
            >
              {healthSaving ? "Saving" : "Save health entry"}
            </button>
          </form>
        </section>
      )}

      {activeTab === "milk" && (
        <section
          id="panel-milk"
          role="tabpanel"
          aria-labelledby="tab-milk"
          className="grid gap-8 lg:grid-cols-12 items-start"
        >
          <div className="lg:col-span-8 space-y-6">
            <div className="pv-card p-6">
              <p className="meta-label">14-day yield</p>
              <h2 className="section-heading mt-1">
                {animal.name}&apos;s milk production
              </h2>
              <div className="mt-5">
                <MilkTrendChart data={data.milkTrend14Days} height={240} />
              </div>
            </div>

            {data.milkRecords.length > 0 && (
              <div className="pv-card divide-y divide-[var(--border-hairline)] px-6">
                {data.milkRecords.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between py-4"
                  >
                    <div>
                      <p className="font-mono text-sm font-medium text-[var(--ink-primary)] tabular-nums">
                        {formatLongDate(m.recordDate)}
                      </p>
                      {m.notes && (
                        <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                          {m.notes}
                        </p>
                      )}
                    </div>
                    <p className="font-mono text-lg font-medium text-[var(--ink-primary)] tabular-nums">
                      {formatLitres(m.quantityLitres)}{" "}
                      <span className="font-sans text-xs font-normal text-[var(--ink-muted)]">
                        L
                      </span>
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submitMilk(false);
            }}
            className="lg:col-span-4 pv-card p-6 space-y-4"
          >
            <h3 className="section-heading">Record daily milk</h3>
            {milkError && (
              <p role="alert" className="text-xs text-[var(--negative)]">
                {milkError}
              </p>
            )}
            <div>
              <label
                htmlFor="profile-milk-date"
                className="block text-xs font-medium text-[var(--ink-secondary)] mb-1"
              >
                Date
              </label>
              <input
                id="profile-milk-date"
                type="date"
                value={milkDate}
                onChange={(e) => setMilkDate(e.target.value)}
                className="pv-input tabular-nums"
              />
            </div>
            <div>
              <label
                htmlFor="profile-milk-litres"
                className="block text-xs font-medium text-[var(--ink-secondary)] mb-1"
              >
                Total litres *
              </label>
              <input
                id="profile-milk-litres"
                type="number"
                inputMode="decimal"
                step="0.1"
                min="0.1"
                required
                value={milkLitres}
                onChange={(e) => setMilkLitres(e.target.value)}
                placeholder="8.5"
                className="pv-input tabular-nums"
              />
            </div>
            <div>
              <label
                htmlFor="profile-milk-notes"
                className="block text-xs font-medium text-[var(--ink-secondary)] mb-1"
              >
                Notes (optional)
              </label>
              <input
                id="profile-milk-notes"
                value={milkNotes}
                onChange={(e) => setMilkNotes(e.target.value)}
                placeholder="Morning and evening combined"
                className="pv-input"
              />
            </div>
            <button
              type="submit"
              disabled={milkSaving}
              className="pv-btn-primary w-full"
            >
              {milkSaving ? "Saving" : "Save daily yield"}
            </button>
          </form>
        </section>
      )}

      {activeTab === "care" && (
        <section
          id="panel-care"
          role="tabpanel"
          aria-labelledby="tab-care"
          className="grid gap-8 lg:grid-cols-12 items-start"
        >
          <div className="lg:col-span-7 space-y-4">
            <h2 className="section-heading">Care tasks</h2>
            {data.reminders.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-[var(--border-control)] bg-[var(--surface)] p-6 text-sm text-[var(--ink-secondary)]">
                No care reminders scheduled for {animal.name}.
              </p>
            ) : (
              <ul className="pv-card divide-y divide-[var(--border-hairline)] px-6">
                {data.reminders.map((r) => {
                  const overdue = r.status === "pending" && r.dueDate < today;
                  return (
                    <li key={r.id} className="flex items-start gap-3 py-4">
                      <button
                        type="button"
                        onClick={() => void toggleReminderStatus(r.id, r.status)}
                        aria-label={`Toggle ${r.title}`}
                        className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition-colors duration-150 ${
                          r.status === "completed"
                            ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]"
                            : "border-[var(--border-control)] text-transparent hover:border-[var(--accent)]"
                        }`}
                      >
                        <Check className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                      </button>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <p
                            className={`text-sm font-medium ${
                              r.status === "completed"
                                ? "line-through text-[var(--ink-muted)]"
                                : "text-[var(--ink-primary)]"
                            }`}
                          >
                            {r.title}
                          </p>
                          <span
                            className={`font-mono text-xs tabular-nums ${
                              overdue
                                ? "font-medium text-[var(--negative)]"
                                : "text-[var(--ink-muted)]"
                            }`}
                          >
                            {formatRelativeDay(r.dueDate, today)} (
                            {formatShortDate(r.dueDate)})
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                          {r.category}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <form
            onSubmit={handleAddReminder}
            className="lg:col-span-5 pv-card p-6 space-y-4"
          >
            <h3 className="section-heading">Schedule reminder</h3>
            <div>
              <label
                htmlFor="profile-rem-title"
                className="block text-xs font-medium text-[var(--ink-secondary)] mb-1"
              >
                Task title *
              </label>
              <input
                id="profile-rem-title"
                required
                value={remTitle}
                onChange={(e) => setRemTitle(e.target.value)}
                placeholder="Veterinary checkup"
                className="pv-input"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="profile-rem-cat"
                  className="block text-xs font-medium text-[var(--ink-secondary)] mb-1"
                >
                  Category
                </label>
                <select
                  id="profile-rem-cat"
                  value={remCategory}
                  onChange={(e) =>
                    setRemCategory(e.target.value as ReminderCategory)
                  }
                  className="pv-input"
                >
                  {REMINDER_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="profile-rem-due"
                  className="block text-xs font-medium text-[var(--ink-secondary)] mb-1"
                >
                  Due date
                </label>
                <input
                  id="profile-rem-due"
                  type="date"
                  value={remDue}
                  onChange={(e) => setRemDue(e.target.value)}
                  className="pv-input tabular-nums"
                />
              </div>
            </div>
            <div>
              <label
                htmlFor="profile-rem-notes"
                className="block text-xs font-medium text-[var(--ink-secondary)] mb-1"
              >
                Notes (optional)
              </label>
              <input
                id="profile-rem-notes"
                value={remNotes}
                onChange={(e) => setRemNotes(e.target.value)}
                placeholder="Doctor name or preparation notes"
                className="pv-input"
              />
            </div>
            <button
              type="submit"
              disabled={remSaving}
              className="pv-btn-primary w-full"
            >
              {remSaving ? "Scheduling" : "Add care reminder"}
            </button>
          </form>
        </section>
      )}

      {activeTab === "voice" && (
        <section
          id="panel-voice"
          role="tabpanel"
          aria-labelledby="tab-voice"
        >
          <VoiceAssistantPanel
            focusAnimal={animal}
            variant="embedded"
            onDataMutated={() => void loadProfile()}
          />
        </section>
      )}

      <MilkDuplicateDialog
        existingRecord={duplicateMilk}
        newLitres={Number(milkLitres) || 0}
        busy={milkSaving}
        onReplace={() => void submitMilk(true)}
        onCancel={() => setDuplicateMilk(null)}
      />

      {/* Printable Veterinary Health Passport */}
      <section className="hidden print:block space-y-6 border-t border-[var(--border-hairline)] pt-6">
        <div>
          <p className="text-xs font-medium text-[var(--ink-muted)]">
            Veterinary health passport · PashuVaani
          </p>
          <h2 className="mt-1 text-2xl font-medium text-[var(--ink-primary)]">
            {animal.name} ({animal.tagNumber})
          </h2>
          <p className="mt-1 text-xs text-[var(--ink-secondary)]">
            {animal.breed || animal.species} · {animal.species} ·{" "}
            {animal.gender} · Age: {formatAgeLabel(animal.ageMonths)} · Weight:{" "}
            {animal.weightKg ? `${animal.weightKg} kg` : "Not recorded"}
          </p>
        </div>

        <div className="space-y-2">
          <h3 className="text-base font-medium text-[var(--ink-primary)]">
            Recent health history
          </h3>
          {data.healthRecords.length === 0 ? (
            <p className="text-xs text-[var(--ink-muted)]">
              No health observations recorded.
            </p>
          ) : (
            <ul className="space-y-1.5 text-xs">
              {data.healthRecords.slice(0, 10).map((h) => (
                <li key={h.id}>
                  <strong>{formatLongDate(h.recordDate)}</strong> [{h.category}]:{" "}
                  {h.description}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="space-y-2">
          <h3 className="text-base font-medium text-[var(--ink-primary)]">
            Recent milk yield
          </h3>
          {data.milkRecords.length === 0 ? (
            <p className="text-xs text-[var(--ink-muted)]">
              No milk entries recorded.
            </p>
          ) : (
            <p className="text-xs">
              Average:{" "}
              {stats.averageMilkLitres !== null
                ? formatLitres(stats.averageMilkLitres)
                : "—"}{" "}
              L/day across {stats.recordedMilkDays} recorded days. Latest
              entries:{" "}
              {data.milkRecords
                .slice(0, 7)
                .map(
                  (m) =>
                    `${formatShortDate(m.recordDate)}: ${formatLitres(m.quantityLitres)} L`
                )
                .join(", ")}
              .
            </p>
          )}
        </div>
      </section>

      <EditAnimalDialog
        key={`${animal.id}-${animal.updatedAt}`}
        open={editOpen}
        animal={animal}
        onSaved={() => {
          setEditOpen(false);
          void loadProfile();
        }}
        onClose={() => setEditOpen(false)}
      />

      <ConfirmDialog
        open={deleteOpen}
        title={`Remove ${animal.name} from your herd?`}
        description={`This permanently removes ${animal.name} (${animal.tagNumber}) along with all linked health notes, milk entries, and care reminders from your farm ledger.`}
        confirmLabel="Remove profile"
        cancelLabel="Keep profile"
        tone="danger"
        busy={deleting}
        onConfirm={() => void handleDeleteAnimal()}
        onCancel={() => setDeleteOpen(false)}
      />
    </div>
  );
}
