"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Calendar, Check, RotateCcw, Trash2 } from "lucide-react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { formatLongDate, formatRelativeDay, getTodayISO } from "@/lib/dates";
import {
  REMINDER_CATEGORIES,
  type Animal,
  type Reminder,
  type ReminderCategory,
} from "@/types/animal";

type CareFilter = "all" | "overdue" | "today" | "upcoming" | "completed";

export function RemindersBoard() {
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [animals, setAnimals] = useState<Animal[]>([]);
  const [today, setToday] = useState(getTodayISO());
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<CareFilter>("all");

  // New reminder form
  const [animalId, setAnimalId] = useState("");
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<ReminderCategory>("Vaccination");
  const [dueDate, setDueDate] = useState(getTodayISO());
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Reschedule & delete states
  const [rescheduleId, setRescheduleId] = useState<number | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<Reminder | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [remRes, animalsRes] = await Promise.all([
        fetch("/api/reminders?status=all", { cache: "no-store" }),
        fetch("/api/animals", { cache: "no-store" }),
      ]);
      const remJson = (await remRes.json()) as {
        today?: string;
        reminders?: Reminder[];
      };
      const animalsJson = (await animalsRes.json()) as { animals?: Animal[] };
      if (remJson.today) setToday(remJson.today);
      setReminders(remJson.reminders ?? []);
      const list = animalsJson.animals ?? [];
      setAnimals(list);
      setAnimalId((prev) => (prev ? prev : list[0] ? String(list[0].id) : ""));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/reminders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          animalId: Number(animalId),
          title: title.trim(),
          category,
          dueDate,
          notes: notes.trim() || null,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || "Could not create reminder.");
      setTitle("");
      setNotes("");
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save reminder.");
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (rem: Reminder) => {
    await fetch(`/api/reminders/${rem.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        status: rem.status === "pending" ? "completed" : "pending",
      }),
    });
    await loadData();
  };

  const saveReschedule = async (id: number) => {
    if (!rescheduleDate) return;
    await fetch(`/api/reminders/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dueDate: rescheduleDate }),
    });
    setRescheduleId(null);
    await loadData();
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await fetch(`/api/reminders/${deleteTarget.id}`, { method: "DELETE" });
      setDeleteTarget(null);
      await loadData();
    } finally {
      setDeleting(false);
    }
  };

  const overdue = reminders.filter(
    (r) => r.status === "pending" && r.dueDate < today
  );
  const dueToday = reminders.filter(
    (r) => r.status === "pending" && r.dueDate === today
  );
  const upcoming = reminders.filter(
    (r) => r.status === "pending" && r.dueDate > today
  );
  const completed = reminders.filter((r) => r.status === "completed");

  const groups: Array<{
    key: Exclude<CareFilter, "all">;
    heading: string;
    subtitle: string;
    dotClass: string;
    titleClass: string;
    items: Reminder[];
  }> = [
    {
      key: "overdue",
      heading: "Overdue",
      subtitle: "Needs attention or rescheduling",
      dotClass: "bg-[var(--negative)]",
      titleClass: "text-[var(--negative)]",
      items: overdue,
    },
    {
      key: "today",
      heading: "Due today",
      subtitle: formatLongDate(today),
      dotClass: "bg-[var(--accent)]",
      titleClass: "text-[var(--ink-primary)]",
      items: dueToday,
    },
    {
      key: "upcoming",
      heading: "Upcoming",
      subtitle: "Planned vaccinations, visits, and care",
      dotClass: "bg-[var(--positive)]",
      titleClass: "text-[var(--ink-primary)]",
      items: upcoming,
    },
    {
      key: "completed",
      heading: "Completed",
      subtitle: "Finished care tasks recorded in the ledger",
      dotClass: "bg-[var(--ink-muted)]",
      titleClass: "text-[var(--ink-secondary)]",
      items: completed,
    },
  ];

  const visibleGroups =
    filter === "all"
      ? groups.filter((g) => g.items.length > 0)
      : groups.filter((g) => g.key === filter);

  const filterOptions: Array<[CareFilter, string, number]> = [
    ["all", "All", reminders.length],
    ["overdue", "Overdue", overdue.length],
    ["today", "Due today", dueToday.length],
    ["upcoming", "Upcoming", upcoming.length],
    ["completed", "Completed", completed.length],
  ];

  return (
    <div className="space-y-8">
      {/* Filter Controls */}
      <div
        role="group"
        aria-label="Filter care schedule"
        className="flex flex-wrap gap-2"
      >
        {filterOptions.map(([key, label, count]) => {
          const active = filter === key;
          return (
            <button
              key={key}
              type="button"
              aria-pressed={active}
              onClick={() => setFilter(key)}
              className={`inline-flex h-9 items-center gap-2 rounded-lg px-3 text-xs font-medium transition-colors duration-150 ${
                active
                  ? "bg-[var(--accent)] text-[var(--accent-ink)]"
                  : "border border-[var(--border-control)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:bg-[var(--surface-raised)] hover:text-[var(--ink-primary)]"
              }`}
            >
              <span>{label}</span>
              <span
                className={`font-mono tabular-nums ${
                  active ? "text-[var(--accent-ink)]/80" : "text-[var(--ink-muted)]"
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      <div className="grid gap-8 lg:grid-cols-12 items-start">
        {/* Left: Organized Care Schedule */}
        <div className="lg:col-span-8 space-y-8">
          {loading ? (
            <div className="h-72 rounded-2xl bg-[var(--surface-raised)]" />
          ) : visibleGroups.length === 0 ||
            (filter !== "all" && visibleGroups[0]?.items.length === 0) ? (
            <div className="rounded-2xl border border-dashed border-[var(--border-control)] bg-[var(--surface)] p-8">
              <p className="text-lg font-medium text-[var(--ink-primary)]">
                No tasks in this view
              </p>
              <p className="mt-2 max-w-md text-sm text-[var(--ink-secondary)]">
                Schedule vaccinations, deworming, or veterinary checkups on the
                right, or tell PashuVaani by voice.
              </p>
            </div>
          ) : (
            visibleGroups.map((group) => (
              <section key={group.key} className="space-y-3">
                <div className="flex items-baseline justify-between border-b border-[var(--border-hairline)] pb-3">
                  <div>
                    <h2
                      className={`inline-flex items-center gap-2 text-lg font-medium ${group.titleClass}`}
                    >
                      <span
                        aria-hidden="true"
                        className={`h-2 w-2 rounded-full ${group.dotClass}`}
                      />
                      <span>{group.heading}</span>
                    </h2>
                    <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                      {group.subtitle}
                    </p>
                  </div>
                  <span className="font-mono text-xs text-[var(--ink-muted)] tabular-nums">
                    {group.items.length}
                  </span>
                </div>

                <ul className="pv-card divide-y divide-[var(--border-hairline)] px-5 sm:px-6">
                  {group.items.map((rem) => {
                    const isOverdue =
                      rem.status === "pending" && rem.dueDate < today;
                    const isRescheduling = rescheduleId === rem.id;
                    return (
                      <li key={rem.id} className="py-5">
                        <div className="flex items-start gap-3">
                          <button
                            type="button"
                            onClick={() => void toggleStatus(rem)}
                            aria-label={
                              rem.status === "pending"
                                ? `Complete ${rem.title}`
                                : `Reopen ${rem.title}`
                            }
                            className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition-colors duration-150 ${
                              rem.status === "completed"
                                ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]"
                                : "border-[var(--border-control)] bg-[var(--surface)] text-transparent hover:border-[var(--accent)] hover:bg-[var(--accent)] hover:text-[var(--accent-ink)]"
                            }`}
                          >
                            <Check className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                          </button>

                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <Link
                                  href={`/animals/${rem.animalId}`}
                                  className="text-sm font-medium text-[var(--ink-primary)] hover:underline"
                                >
                                  {rem.animalName}
                                </Link>
                                <span className="tag-stamp">
                                  {rem.animalTag}
                                </span>
                              </div>
                              <span
                                className={`font-mono text-xs tabular-nums ${
                                  isOverdue
                                    ? "font-medium text-[var(--negative)]"
                                    : "text-[var(--ink-muted)]"
                                }`}
                              >
                                {formatRelativeDay(rem.dueDate, today)} ·{" "}
                                {formatLongDate(rem.dueDate)}
                              </span>
                            </div>

                            <p
                              className={`mt-1.5 text-sm font-medium ${
                                rem.status === "completed"
                                  ? "line-through text-[var(--ink-muted)]"
                                  : "text-[var(--ink-primary)]"
                              }`}
                            >
                              {rem.title}
                            </p>

                            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[var(--ink-muted)]">
                              <span>{rem.category}</span>
                              {rem.notes && rem.notes !== rem.title && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-[var(--ink-secondary)]">
                                    {rem.notes}
                                  </span>
                                </>
                              )}
                            </div>

                            {/* Quiet Actions */}
                            <div className="mt-3 flex flex-wrap items-center gap-4 text-xs">
                              {rem.status === "completed" ? (
                                <button
                                  type="button"
                                  onClick={() => void toggleStatus(rem)}
                                  className="inline-flex items-center gap-1.5 text-[var(--ink-secondary)] transition-colors duration-150 hover:text-[var(--ink-primary)]"
                                >
                                  <RotateCcw className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                                  <span>Reopen</span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRescheduleId(
                                      isRescheduling ? null : rem.id
                                    );
                                    setRescheduleDate(rem.dueDate);
                                  }}
                                  className="inline-flex items-center gap-1.5 text-[var(--ink-secondary)] transition-colors duration-150 hover:text-[var(--ink-primary)]"
                                >
                                  <Calendar className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                                  <span>Reschedule</span>
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => setDeleteTarget(rem)}
                                className="inline-flex items-center gap-1.5 text-[var(--ink-muted)] transition-colors duration-150 hover:text-[var(--negative)]"
                              >
                                <Trash2 className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                                <span>Delete</span>
                              </button>
                            </div>

                            {isRescheduling && (
                              <div className="mt-3 flex flex-wrap items-center gap-2">
                                <input
                                  type="date"
                                  aria-label="New due date"
                                  value={rescheduleDate}
                                  onChange={(e) =>
                                    setRescheduleDate(e.target.value)
                                  }
                                  className="pv-input w-auto min-h-0 h-9 py-1 text-xs tabular-nums"
                                />
                                <button
                                  type="button"
                                  onClick={() => void saveReschedule(rem.id)}
                                  className="pv-btn-primary h-9 px-3 text-xs"
                                >
                                  Update date
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))
          )}
        </div>

        {/* Right: Schedule New Care Task */}
        <form
          onSubmit={handleCreate}
          className="lg:col-span-4 pv-card p-6 space-y-4"
        >
          <div>
            <p className="meta-label">Plan ahead</p>
            <h2 className="section-heading mt-1">New care reminder</h2>
          </div>

          {error && (
            <p role="alert" className="text-xs text-[var(--negative)]">
              {error}
            </p>
          )}

          <div>
            <label
              htmlFor="rem-animal"
              className="block text-xs font-medium text-[var(--ink-secondary)] mb-1"
            >
              Animal *
            </label>
            <select
              id="rem-animal"
              name="animalId"
              required
              value={animalId}
              onChange={(e) => setAnimalId(e.target.value)}
              className="pv-input"
            >
              {animals.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.tagNumber})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="rem-title"
              className="block text-xs font-medium text-[var(--ink-secondary)] mb-1"
            >
              Care task *
            </label>
            <input
              id="rem-title"
              name="title"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="FMD vaccination booster"
              className="pv-input"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="rem-cat"
                className="block text-xs font-medium text-[var(--ink-secondary)] mb-1"
              >
                Category
              </label>
              <select
                id="rem-cat"
                name="category"
                value={category}
                onChange={(e) =>
                  setCategory(e.target.value as ReminderCategory)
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
                htmlFor="rem-due"
                className="block text-xs font-medium text-[var(--ink-secondary)] mb-1"
              >
                Due date *
              </label>
              <input
                id="rem-due"
                name="dueDate"
                type="date"
                required
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="pv-input tabular-nums"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="rem-notes"
              className="block text-xs font-medium text-[var(--ink-secondary)] mb-1"
            >
              Notes (optional)
            </label>
            <textarea
              id="rem-notes"
              name="notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Veterinarian contact or preparation"
              className="pv-input resize-y"
            />
          </div>

          <button
            type="submit"
            disabled={saving || !animalId}
            className="pv-btn-primary w-full"
          >
            {saving ? "Scheduling" : "Schedule reminder"}
          </button>
        </form>
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete care reminder?"
        description={
          deleteTarget
            ? `Remove "${deleteTarget.title}" scheduled for ${deleteTarget.animalName}?`
            : ""
        }
        confirmLabel="Delete reminder"
        tone="danger"
        busy={deleting}
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
