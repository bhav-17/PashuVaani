"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ArrowRight, Check, Mic, Plus } from "lucide-react";
import { MilkTrendChart } from "@/components/MilkTrendChart";
import { FARM_HERO_IMAGE, getAnimalPhotoUrl } from "@/lib/animal-media";
import {
  formatLongDate,
  formatRelativeDay,
  formatShortDate,
} from "@/lib/dates";
import { formatLitres } from "@/lib/format";
import type { DashboardData, Reminder } from "@/types/animal";

export default function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [completingId, setCompletingId] = useState<number | null>(null);

  const loadDashboard = useCallback(async () => {
    try {
      const res = await fetch("/api/dashboard", { cache: "no-store" });
      if (!res.ok) throw new Error("Could not load farm overview.");
      const json = (await res.json()) as DashboardData;
      setData(json);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load dashboard.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/dashboard", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error("Could not load farm overview.");
        return (await res.json()) as DashboardData;
      })
      .then((json) => {
        if (!active) return;
        setData(json);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(
          err instanceof Error ? err.message : "Failed to load dashboard."
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleCompleteReminder = async (reminder: Reminder) => {
    setCompletingId(reminder.id);
    try {
      await fetch(`/api/reminders/${reminder.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "completed" }),
      });
      await loadDashboard();
    } finally {
      setCompletingId(null);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-[1320px] px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        <div className="h-[320px] rounded-2xl bg-[var(--surface-raised)]" />
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-7 h-80 rounded-2xl bg-[var(--surface-raised)]" />
          <div className="lg:col-span-5 h-80 rounded-2xl bg-[var(--surface-raised)]" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="mx-auto max-w-xl px-6 py-20 text-center">
        <h1 className="display-page">Unable to load farm ledger</h1>
        <p className="mt-3 text-sm text-[var(--ink-secondary)]">{error}</p>
        <button
          type="button"
          onClick={() => void loadDashboard()}
          className="pv-btn-primary mt-6"
        >
          Retry
        </button>
      </div>
    );
  }

  const { totals, settings } = data;
  const speciesLine = totals.speciesBreakdown
    .map((s) => `${s.count} ${s.species}${s.count > 1 ? "s" : ""}`)
    .join(" · ");

  return (
    <div className="page-enter mx-auto max-w-[1320px] px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-12">
      {/* 1. Farm Ledger Header + Courtyard Moment */}
      <section className="grid gap-8 lg:grid-cols-12 lg:items-center">
        <div className="lg:col-span-7 space-y-6">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--ink-muted)]">
            <span className="font-mono tabular-nums">
              {formatLongDate(data.today)}
            </span>
            {settings.villageLocation && (
              <>
                <span aria-hidden="true">·</span>
                <span>{settings.villageLocation}</span>
              </>
            )}
            {settings.farmerName && (
              <>
                <span aria-hidden="true">·</span>
                <span>{settings.farmerName}</span>
              </>
            )}
          </div>

          <h1 className="display-hero">{settings.farmName}</h1>

          <p className="max-w-xl text-base leading-relaxed text-[var(--ink-secondary)]">
            Daily ledger for{" "}
            <span className="font-medium text-[var(--ink-primary)] tabular-nums">
              {totals.totalAnimals}{" "}
              {totals.totalAnimals === 1 ? "animal" : "animals"}
            </span>
            {totals.todayMilkLitres > 0
              ? `, with ${formatLitres(totals.todayMilkLitres)} L harvested today`
              : ", with no milk harvest logged yet today"}
            {totals.overdueReminders > 0
              ? ` and ${totals.overdueReminders} overdue care ${totals.overdueReminders === 1 ? "task" : "tasks"}.`
              : totals.pendingReminders > 0
                ? ` and ${totals.pendingReminders} scheduled care ${totals.pendingReminders === 1 ? "task" : "tasks"}.`
                : "."}
          </p>

          {/* One primary action + one secondary action */}
          <div className="flex flex-wrap items-center gap-3">
            <Link href="/assistant" className="pv-btn-primary h-11 px-5">
              <Mic className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              <span>Speak to PashuVaani</span>
            </Link>

            <Link href="/milk" className="pv-btn-secondary h-11 px-5">
              <span>Log milk yield</span>
            </Link>
          </div>
        </div>

        {/* Courtyard Photograph (LCP high priority) */}
        <div className="lg:col-span-5">
          <figure className="pv-card overflow-hidden">
            <div className="aspect-[16/10] lg:aspect-[5/4] w-full overflow-hidden bg-[var(--surface-raised)]">
              <img
                src={FARM_HERO_IMAGE}
                alt="Indigenous Indian Gir cow standing in morning light under a wooden homestead dairy shed"
                fetchPriority="high"
                width={1200}
                height={960}
                className="h-full w-full object-cover object-center"
              />
            </div>
            <figcaption className="flex items-center justify-between gap-4 border-t border-[var(--border-hairline)] bg-[var(--surface)] px-5 py-3 text-xs">
              <span className="font-medium text-[var(--ink-secondary)]">
                {speciesLine || "Herd ready"}
              </span>
              <Link
                href="/animals"
                className="inline-flex items-center gap-1.5 font-medium text-[var(--accent)] transition-colors duration-150 hover:text-[var(--accent-hover)] whitespace-nowrap"
              >
                <span>View herd</span>
                <ArrowRight className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              </Link>
            </figcaption>
          </figure>
        </div>
      </section>

      {/* 2. Production Chart + Herd & Care Summary */}
      <section className="grid gap-6 lg:grid-cols-12 items-start">
        {/* Main Chart Anchor (7 cols) */}
        <div className="lg:col-span-7 pv-card p-6">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border-hairline)] pb-5">
            <div>
              <p className="meta-label">Daily milk production</p>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-[32px] font-medium leading-none tracking-[-0.02em] text-[var(--ink-primary)] tabular-nums">
                  {formatLitres(totals.todayMilkLitres)}
                </span>
                <span className="text-sm text-[var(--ink-muted)]">litres</span>
              </div>
              <p className="mt-2 text-xs text-[var(--ink-muted)] tabular-nums">
                {totals.todayMilkEntries > 0
                  ? `${totals.todayMilkEntries} ${totals.todayMilkEntries === 1 ? "animal" : "animals"} logged today`
                  : "No entries logged today"}
                {totals.recordedDaysAverageMilk !== null
                  ? ` · ${formatLitres(totals.recordedDaysAverageMilk)} L avg across ${totals.totalRecordedMilkDays} recorded ${totals.totalRecordedMilkDays === 1 ? "day" : "days"}`
                  : ""}
              </p>
            </div>

            <Link
              href="/milk"
              className="pv-btn-secondary h-9 px-3 text-xs"
            >
              <span>Production</span>
              <ArrowRight className="h-4 w-4 text-[var(--ink-muted)]" strokeWidth={1.5} aria-hidden="true" />
            </Link>
          </div>

          <div className="mt-6">
            <div className="mb-3 flex items-center justify-between text-xs text-[var(--ink-muted)]">
              <span>Last 14 days</span>
              <span className="font-mono">Litres / day</span>
            </div>
            <MilkTrendChart
              data={data.milkTrend14Days}
              height={280}
              emptyMessage="Record today's harvest on the Production screen or tell PashuVaani by voice."
            />
          </div>
        </div>

        {/* Right Ledger Stack (5 cols) */}
        <div className="lg:col-span-5 pv-card divide-y divide-[var(--border-hairline)]">
          {/* Herd Roster */}
          <div className="p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="meta-label">Herd in care</p>
                <p className="mt-2 text-[32px] font-medium leading-none tracking-[-0.02em] text-[var(--ink-primary)] tabular-nums">
                  {totals.totalAnimals}
                </p>
                <p className="mt-2 text-xs text-[var(--ink-muted)]">
                  {speciesLine || "No animals registered yet"}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Link
                  href="/animals/new"
                  className="pv-btn-secondary h-8 px-3 text-xs"
                >
                  <Plus className="h-4 w-4 text-[var(--ink-muted)]" strokeWidth={1.5} aria-hidden="true" />
                  <span>Register</span>
                </Link>
              </div>
            </div>

            {data.animals.length > 0 && (
              <div className="mt-5 space-y-2">
                {data.animals.slice(0, 3).map((animal) => (
                  <Link
                    key={animal.id}
                    href={`/animals/${animal.id}`}
                    className="flex items-center justify-between gap-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-page)] p-2 pr-3 transition-colors duration-150 hover:border-[var(--border-strong)]"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={getAnimalPhotoUrl(animal.photoUrl, animal.species)}
                        alt={animal.name}
                        loading="lazy"
                        className="h-11 w-12 rounded-md object-cover shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-medium text-[var(--ink-primary)] truncate">
                            {animal.name}
                          </p>
                          <span className="tag-stamp shrink-0">
                            {animal.tagNumber}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-[var(--ink-muted)] truncate">
                          {animal.breed || animal.species} · {animal.species}
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-mono text-sm font-medium text-[var(--ink-primary)] tabular-nums">
                        {animal.latestMilkLitres !== null
                          ? `${formatLitres(animal.latestMilkLitres)} L`
                          : "—"}
                      </p>
                      <p className="text-xs text-[var(--ink-muted)]">
                        {animal.latestMilkDate
                          ? formatShortDate(animal.latestMilkDate)
                          : "No yield"}
                      </p>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>

          {/* Pending Care */}
          <div className="p-6 flex items-center justify-between gap-4">
            <div>
              <p className="meta-label">Care &amp; reminders</p>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-[28px] font-medium leading-none tracking-[-0.02em] text-[var(--ink-primary)] tabular-nums">
                  {totals.pendingReminders}
                </span>
                <span className="text-sm text-[var(--ink-muted)]">pending</span>
              </div>
              <p className="mt-2 flex items-center gap-2 text-xs text-[var(--ink-muted)] tabular-nums">
                {totals.overdueReminders > 0 ? (
                  <span className="inline-flex items-center gap-1.5 font-medium text-[var(--negative)]">
                    <span
                      aria-hidden="true"
                      className="h-1.5 w-1.5 rounded-full bg-[var(--negative)]"
                    />
                    {totals.overdueReminders} overdue
                  </span>
                ) : (
                  <span>Nothing overdue</span>
                )}
                <span aria-hidden="true">·</span>
                <span>{totals.dueTodayReminders} due today</span>
              </p>
            </div>
            <Link
              href="/reminders"
              className="pv-btn-secondary h-9 px-3 text-xs"
            >
              Schedule
            </Link>
          </div>

          {/* Health Watch */}
          <div className="p-6 flex items-center justify-between gap-4">
            <div>
              <p className="meta-label">Health watch</p>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-[28px] font-medium leading-none tracking-[-0.02em] text-[var(--ink-primary)] tabular-nums">
                  {data.recentHealthRecords.length}
                </span>
                <span className="text-sm text-[var(--ink-muted)]">
                  {data.recentHealthRecords.length === 1 ? "entry" : "recent entries"}
                </span>
              </div>
              <p className="mt-2 flex items-center gap-2 text-xs text-[var(--ink-muted)] tabular-nums">
                {totals.recentHealthAlerts > 0 ? (
                  <span className="inline-flex items-center gap-1.5 font-medium text-[var(--negative)]">
                    <span
                      aria-hidden="true"
                      className="h-1.5 w-1.5 rounded-full bg-[var(--negative)]"
                    />
                    {totals.recentHealthAlerts} symptom{" "}
                    {totals.recentHealthAlerts === 1 ? "note" : "notes"} flagged
                  </span>
                ) : (
                  <span>No acute symptoms logged</span>
                )}
              </p>
            </div>
            <Link href="/health" className="pv-btn-secondary h-9 px-3 text-xs">
              Ledger
            </Link>
          </div>
        </div>
      </section>

      {/* 3. Chronological Activity Ledger & Upcoming Care */}
      <section className="grid gap-8 lg:grid-cols-12 items-start">
        {/* Activity Feed */}
        <div className="lg:col-span-7">
          <div className="flex items-end justify-between border-b border-[var(--border-hairline)] pb-4">
            <div>
              <p className="meta-label">Chronological ledger</p>
              <h2 className="section-heading mt-1">Recent farm activity</h2>
            </div>
            <Link
              href="/health"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent)] transition-colors duration-150 hover:text-[var(--accent-hover)]"
            >
              <span>All health notes</span>
              <ArrowRight className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            </Link>
          </div>

          {data.recentActivity.length === 0 ? (
            <div className="mt-6 rounded-2xl border border-dashed border-[var(--border-control)] bg-[var(--surface)] p-8">
              <p className="text-lg font-medium text-[var(--ink-primary)]">
                Your farm journal starts today
              </p>
              <p className="mt-2 max-w-lg text-sm leading-relaxed text-[var(--ink-secondary)]">
                Speak naturally to PashuVaani or log a health note, milk yield,
                or care reminder. Every saved entry appears here in
                chronological order.
              </p>
              <div className="mt-5 flex flex-wrap gap-3">
                <Link href="/assistant" className="pv-btn-primary h-9 px-4 text-xs">
                  Open voice assistant
                </Link>
                <Link href="/milk" className="pv-btn-secondary h-9 px-4 text-xs">
                  Record milk
                </Link>
              </div>
            </div>
          ) : (
            <ol className="divide-y divide-[var(--border-hairline)]">
              {data.recentActivity.slice(0, 8).map((ev) => (
                <li
                  key={ev.id}
                  className="grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4 py-4"
                >
                  <div className="sm:col-span-3">
                    <p className="text-xs font-medium text-[var(--ink-primary)]">
                      {formatRelativeDay(ev.date, data.today)}
                    </p>
                    <p className="mt-0.5 font-mono text-xs text-[var(--ink-muted)] tabular-nums">
                      {formatShortDate(ev.date)}
                    </p>
                  </div>
                  <div className="sm:col-span-9">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/animals/${ev.animalId}`}
                        className="text-sm font-medium text-[var(--ink-primary)] hover:underline"
                      >
                        {ev.animalName}
                      </Link>
                      <span className="tag-stamp">{ev.animalTag}</span>
                      <span className="ml-auto inline-flex items-center gap-1.5 text-xs text-[var(--ink-muted)]">
                        <span
                          aria-hidden="true"
                          className={`h-1.5 w-1.5 rounded-full ${
                            ev.isSerious
                              ? "bg-[var(--negative)]"
                              : ev.type === "milk"
                                ? "bg-[var(--positive)]"
                                : "bg-[var(--ink-muted)]"
                          }`}
                        />
                        <span
                          className={
                            ev.isSerious
                              ? "font-medium text-[var(--negative)]"
                              : undefined
                          }
                        >
                          {ev.category ?? ev.type}
                        </span>
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-[var(--ink-primary)]">
                      {ev.title}
                    </p>
                    {ev.description && ev.description !== ev.title && (
                      <p className="mt-0.5 text-xs leading-relaxed text-[var(--ink-secondary)]">
                        {ev.description}
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>

        {/* Upcoming Care Tasks */}
        <div className="lg:col-span-5">
          <div className="flex items-end justify-between border-b border-[var(--border-hairline)] pb-4">
            <div>
              <p className="meta-label">Care schedule</p>
              <h2 className="section-heading mt-1">Upcoming care</h2>
            </div>
            <Link
              href="/reminders"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent)] transition-colors duration-150 hover:text-[var(--accent-hover)]"
            >
              <span>Manage all</span>
              <ArrowRight className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            </Link>
          </div>

          {data.upcomingReminders.length === 0 ? (
            <div className="mt-6 rounded-2xl border border-dashed border-[var(--border-control)] bg-[var(--surface)] p-6">
              <p className="text-base font-medium text-[var(--ink-primary)]">
                All clear for now
              </p>
              <p className="mt-1 text-sm text-[var(--ink-secondary)]">
                No pending vaccinations, deworming, or veterinary visits are
                scheduled yet.
              </p>
              <Link
                href="/reminders"
                className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent)] underline underline-offset-4"
              >
                Schedule a care reminder
              </Link>
            </div>
          ) : (
            <ul className="mt-2 divide-y divide-[var(--border-hairline)]">
              {data.upcomingReminders.slice(0, 6).map((rem) => {
                const isOverdue = rem.dueDate < data.today;
                const isDueToday = rem.dueDate === data.today;
                return (
                  <li key={rem.id} className="flex items-start gap-3 py-4">
                    <button
                      type="button"
                      disabled={completingId === rem.id}
                      onClick={() => void handleCompleteReminder(rem)}
                      aria-label={`Mark "${rem.title}" complete`}
                      className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[var(--border-control)] bg-[var(--surface)] text-transparent transition-colors duration-150 hover:border-[var(--accent)] hover:bg-[var(--accent)] hover:text-[var(--accent-ink)] disabled:opacity-40"
                    >
                      <Check className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                    </button>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <Link
                          href={`/animals/${rem.animalId}`}
                          className="inline-flex items-center gap-2 text-xs font-medium text-[var(--ink-primary)] hover:underline"
                        >
                          <span>{rem.animalName}</span>
                          <span className="tag-stamp">{rem.animalTag}</span>
                        </Link>
                        <span
                          className={`font-mono text-xs tabular-nums ${
                            isOverdue
                              ? "font-medium text-[var(--negative)]"
                              : isDueToday
                                ? "font-medium text-[var(--accent)]"
                                : "text-[var(--ink-muted)]"
                          }`}
                        >
                          {isOverdue
                            ? `Overdue · ${formatShortDate(rem.dueDate)}`
                            : formatRelativeDay(rem.dueDate, data.today)}
                        </span>
                      </div>
                      <p className="mt-1 text-sm font-medium text-[var(--ink-primary)]">
                        {rem.title}
                      </p>
                      <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                        {rem.category}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
