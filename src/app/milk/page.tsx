"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Download, Trash2 } from "lucide-react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { MilkDuplicateDialog } from "@/components/MilkDuplicateDialog";
import { MilkTrendChart } from "@/components/MilkTrendChart";
import { getAnimalPhotoUrl } from "@/lib/animal-media";
import { formatLongDate, formatShortDate, getTodayISO } from "@/lib/dates";
import { formatLitres } from "@/lib/format";
import type {
  Animal,
  DailyMilkPoint,
  MilkRecord,
  PerAnimalMilkSummary,
} from "@/types/animal";

interface MilkPageResponse {
  today: string;
  summary: {
    todayTotal: number;
    totalAllTime: number;
    recordedDays: number;
    averagePerRecordedDay: number | null;
  };
  trend: DailyMilkPoint[];
  perAnimal: PerAnimalMilkSummary[];
  records: MilkRecord[];
}

export default function MilkProductionPage() {
  const [data, setData] = useState<MilkPageResponse | null>(null);
  const [animals, setAnimals] = useState<Animal[]>([]);
  const [loading, setLoading] = useState(true);
  const [days, setDays] = useState<7 | 14 | 30>(14);
  const [filterAnimalId, setFilterAnimalId] = useState<string>("all");

  // Entry form
  const [animalId, setAnimalId] = useState<string>("");
  const [recordDate, setRecordDate] = useState(getTodayISO());
  const [quantityLitres, setQuantityLitres] = useState("");
  const [morningLitres, setMorningLitres] = useState("");
  const [eveningLitres, setEveningLitres] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);
  const [duplicateRecord, setDuplicateRecord] = useState<MilkRecord | null>(
    null
  );
  const [deleteTarget, setDeleteTarget] = useState<MilkRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const params = new URLSearchParams({ days: String(days) });
      if (filterAnimalId !== "all") params.set("animalId", filterAnimalId);

      const [milkRes, animalsRes] = await Promise.all([
        fetch(`/api/milk?${params.toString()}`, { cache: "no-store" }),
        fetch("/api/animals", { cache: "no-store" }),
      ]);
      const milkJson = (await milkRes.json()) as MilkPageResponse;
      const animalsJson = (await animalsRes.json()) as { animals?: Animal[] };
      setData(milkJson);
      const list = animalsJson.animals ?? [];
      setAnimals(list);
      setAnimalId((prev) => (prev ? prev : list[0] ? String(list[0].id) : ""));
    } finally {
      setLoading(false);
    }
  }, [days, filterAnimalId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const submitEntry = async (replaceExisting = false) => {
    setSaving(true);
    setFormError(null);
    setFormSuccess(null);
    try {
      const res = await fetch("/api/milk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          animalId: Number(animalId),
          recordDate,
          quantityLitres: Number(quantityLitres),
          notes: notes.trim() || null,
          replaceExisting,
        }),
      });
      const json = (await res.json()) as {
        error?: string;
        existingRecord?: MilkRecord;
        updated?: boolean;
      };
      if (res.status === 409 && json.existingRecord) {
        setDuplicateRecord(json.existingRecord);
        return;
      }
      if (!res.ok) throw new Error(json.error || "Could not record milk.");

      setDuplicateRecord(null);
      setQuantityLitres("");
      setMorningLitres("");
      setEveningLitres("");
      setNotes("");
      setFormSuccess(
        json.updated
          ? "Updated daily milk total."
          : "Daily milk yield recorded."
      );
      await loadData();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to save.");
    } finally {
      setSaving(false);
    }
  };

  const applySessionSplit = (nextMorning: string, nextEvening: string) => {
    setMorningLitres(nextMorning);
    setEveningLitres(nextEvening);
    const m = Number.parseFloat(nextMorning) || 0;
    const ev = Number.parseFloat(nextEvening) || 0;
    const sum = Math.round((m + ev) * 100) / 100;
    if (sum > 0) {
      setQuantityLitres(String(sum));
      const parts: string[] = [];
      if (m > 0) parts.push(`Morning ${m} L`);
      if (ev > 0) parts.push(`Evening ${ev} L`);
      setNotes(parts.join(" · "));
    }
  };

  const exportCsv = () => {
    if (!data?.records.length) return;
    const rows = [
      ["Date", "Animal", "Tag", "Litres", "Notes"],
      ...data.records.map((r) => [
        r.recordDate,
        r.animalName ?? "",
        r.animalTag ?? "",
        formatLitres(r.quantityLitres),
        (r.notes ?? "").replace(/"/g, '""'),
      ]),
    ];
    const csv = rows
      .map((cols) => cols.map((c) => `"${c}"`).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `pashuvaani-milk-${getTodayISO()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDeleteRecord = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await fetch(`/api/milk/${deleteTarget.id}`, { method: "DELETE" });
      setDeleteTarget(null);
      await loadData();
    } finally {
      setDeleting(false);
    }
  };

  const maxAnimalAvg = Math.max(
    1,
    ...(data?.perAnimal.map((p) => p.averageLitres) ?? [1])
  );

  return (
    <div className="page-enter mx-auto max-w-[1320px] px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-10">
      {/* Header & Summary Figures */}
      <header className="border-b border-[var(--border-hairline)] pb-6">
        <p className="meta-label">Milk production</p>
        <div className="mt-1 flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h1 className="display-page">Daily harvest &amp; yield</h1>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-[var(--ink-secondary)]">
              One combined daily entry per animal keeps harvest totals accurate
              and easy to compare across weeks.
            </p>
          </div>

          {data && (
            <dl className="flex flex-wrap gap-8 sm:gap-10">
              <div>
                <dt className="meta-label">Today</dt>
                <dd className="mt-1 text-[28px] font-medium leading-none tracking-[-0.02em] text-[var(--ink-primary)] tabular-nums">
                  {formatLitres(data.summary.todayTotal)}{" "}
                  <span className="text-sm font-normal text-[var(--ink-muted)]">
                    L
                  </span>
                </dd>
              </div>
              <div>
                <dt className="meta-label">Recorded-day avg</dt>
                <dd className="mt-1 text-[28px] font-medium leading-none tracking-[-0.02em] text-[var(--ink-primary)] tabular-nums">
                  {data.summary.averagePerRecordedDay !== null
                    ? formatLitres(data.summary.averagePerRecordedDay)
                    : "—"}{" "}
                  {data.summary.averagePerRecordedDay !== null && (
                    <span className="text-sm font-normal text-[var(--ink-muted)]">
                      L
                    </span>
                  )}
                </dd>
              </div>
              <div>
                <dt className="meta-label">Cumulative</dt>
                <dd className="mt-1 text-[28px] font-medium leading-none tracking-[-0.02em] text-[var(--ink-primary)] tabular-nums">
                  {formatLitres(data.summary.totalAllTime)}{" "}
                  <span className="text-sm font-normal text-[var(--ink-muted)]">
                    L
                  </span>
                </dd>
              </div>
            </dl>
          )}
        </div>
      </header>

      {/* Main Chart + Entry Form */}
      <section className="grid gap-6 lg:grid-cols-12 items-start">
        <div className="lg:col-span-8 pv-card p-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-hairline)] pb-4">
            <div role="group" aria-label="Chart range" className="flex items-center gap-2">
              {([7, 14, 30] as Array<7 | 14 | 30>).map((d) => (
                <button
                  key={d}
                  type="button"
                  aria-pressed={days === d}
                  onClick={() => setDays(d)}
                  className={`inline-flex h-9 items-center rounded-lg px-3 text-xs font-medium transition-colors duration-150 ${
                    days === d
                      ? "bg-[var(--accent)] text-[var(--accent-ink)]"
                      : "border border-[var(--border-control)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:bg-[var(--surface-raised)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  {d} days
                </button>
              ))}
            </div>

            <select
              aria-label="Filter chart by animal"
              value={filterAnimalId}
              onChange={(e) => setFilterAnimalId(e.target.value)}
              className="pv-input w-full sm:w-52 min-h-0 h-9 py-1 text-xs"
            >
              <option value="all">Whole farm</option>
              {animals.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.tagNumber})
                </option>
              ))}
            </select>
          </div>

          <div className="mt-6">
            {loading || !data ? (
              <div className="h-[300px] rounded-xl bg-[var(--surface-raised)]" />
            ) : (
              <MilkTrendChart
                data={data.trend}
                height={310}
                emptyMessage="Log your first daily milk entry using the form on the right to see your herd's yield curve."
              />
            )}
          </div>
        </div>

        {/* Daily Milk Entry Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitEntry(false);
          }}
          className="lg:col-span-4 pv-card p-6 space-y-4"
        >
          <div>
            <p className="meta-label">Daily entry</p>
            <h2 className="section-heading mt-1">Record harvest</h2>
          </div>

          {formError && (
            <p
              role="alert"
              className="rounded-lg bg-[var(--negative-soft)] px-3 py-2 text-xs text-[var(--negative)]"
            >
              {formError}
            </p>
          )}
          {formSuccess && (
            <p
              role="status"
              className="rounded-lg bg-[var(--positive-soft)] px-3 py-2 text-xs font-medium text-[var(--positive)]"
            >
              {formSuccess}
            </p>
          )}

          <div>
            <label
              htmlFor="milk-animal"
              className="block text-xs font-medium text-[var(--ink-secondary)] mb-1"
            >
              Animal *
            </label>
            <select
              id="milk-animal"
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

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="milk-date"
                className="block text-xs font-medium text-[var(--ink-secondary)] mb-1"
              >
                Date *
              </label>
              <input
                id="milk-date"
                name="recordDate"
                type="date"
                required
                value={recordDate}
                onChange={(e) => setRecordDate(e.target.value)}
                className="pv-input tabular-nums"
              />
            </div>

            <div>
              <label
                htmlFor="milk-litres"
                className="block text-xs font-medium text-[var(--ink-secondary)] mb-1"
              >
                Total litres *
              </label>
              <input
                id="milk-litres"
                name="quantityLitres"
                type="number"
                inputMode="decimal"
                step="0.1"
                min="0.1"
                max="120"
                required
                value={quantityLitres}
                onChange={(e) => setQuantityLitres(e.target.value)}
                placeholder="8.0"
                className="pv-input tabular-nums"
              />
            </div>
          </div>

          {/* Morning + Evening Helper */}
          <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-page)] p-3 space-y-2">
            <p className="text-xs font-medium text-[var(--ink-muted)]">
              Morning + evening helper (auto-sums total)
            </p>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                inputMode="decimal"
                step="0.1"
                min="0"
                value={morningLitres}
                onChange={(e) =>
                  applySessionSplit(e.target.value, eveningLitres)
                }
                placeholder="Morning (L)"
                aria-label="Morning milk in litres"
                className="pv-input min-h-0 h-9 py-1.5 text-xs tabular-nums"
              />
              <input
                type="number"
                inputMode="decimal"
                step="0.1"
                min="0"
                value={eveningLitres}
                onChange={(e) =>
                  applySessionSplit(morningLitres, e.target.value)
                }
                placeholder="Evening (L)"
                aria-label="Evening milk in litres"
                className="pv-input min-h-0 h-9 py-1.5 text-xs tabular-nums"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="milk-notes"
              className="block text-xs font-medium text-[var(--ink-secondary)] mb-1"
            >
              Notes (optional)
            </label>
            <input
              id="milk-notes"
              name="notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Morning and evening total"
              className="pv-input"
            />
          </div>

          <button
            type="submit"
            disabled={saving || !animalId}
            className="pv-btn-primary w-full"
          >
            {saving ? "Saving" : "Save daily yield"}
          </button>
        </form>
      </section>

      {/* Per-Animal Performance & Historical Ledger */}
      <section className="grid gap-8 lg:grid-cols-12 items-start">
        {/* Per-Animal Breakdown */}
        <div className="lg:col-span-5">
          <div className="border-b border-[var(--border-hairline)] pb-4">
            <p className="meta-label">By individual</p>
            <h2 className="section-heading mt-1">Per-animal yield</h2>
          </div>

          <div className="mt-2 divide-y divide-[var(--border-hairline)]">
            {data?.perAnimal.map((item) => {
              const animalObj = animals.find((a) => a.id === item.animalId);
              const ratio =
                item.averageLitres > 0
                  ? Math.max(0.06, Math.min(1, item.averageLitres / maxAnimalAvg))
                  : 0;

              return (
                <div key={item.animalId} className="py-4 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <Link
                      href={`/animals/${item.animalId}`}
                      className="flex items-center gap-3 group min-w-0"
                    >
                      <img
                        src={getAnimalPhotoUrl(
                          animalObj?.photoUrl,
                          item.species
                        )}
                        alt={item.animalName}
                        loading="lazy"
                        className="h-11 w-12 rounded-lg object-cover shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-medium text-[var(--ink-primary)] group-hover:underline truncate">
                            {item.animalName}
                          </p>
                          <span className="tag-stamp shrink-0">
                            {item.tagNumber}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-[var(--ink-muted)] tabular-nums">
                          {item.recordedDays}{" "}
                          {item.recordedDays === 1 ? "day" : "days"} recorded
                        </p>
                      </div>
                    </Link>

                    <div className="text-right shrink-0">
                      <p className="font-mono text-base font-medium text-[var(--ink-primary)] tabular-nums">
                        {item.recordedDays > 0
                          ? `${formatLitres(item.averageLitres)} L`
                          : "—"}
                      </p>
                      <p className="mt-0.5 text-xs text-[var(--ink-muted)] tabular-nums">
                        {item.latestLitres !== null && item.latestDate
                          ? `Last ${formatLitres(item.latestLitres)} L · ${formatShortDate(item.latestDate)}`
                          : "No entries"}
                      </p>
                    </div>
                  </div>

                  {ratio > 0 && (
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-raised)]">
                      <div
                        style={{
                          transform: `scaleX(${ratio})`,
                          transformOrigin: "left",
                        }}
                        className="h-full w-full rounded-full bg-[var(--accent)] transition-transform duration-300"
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Historical Milk Ledger */}
        <div className="lg:col-span-7">
          <div className="flex items-end justify-between gap-4 border-b border-[var(--border-hairline)] pb-4">
            <div>
              <p className="meta-label">Ledger</p>
              <h2 className="section-heading mt-1">Historical records</h2>
            </div>
            {data && data.records.length > 0 && (
              <button
                type="button"
                onClick={exportCsv}
                className="pv-btn-secondary h-9 px-3 text-xs"
              >
                <Download className="h-4 w-4 text-[var(--ink-muted)]" strokeWidth={1.5} aria-hidden="true" />
                <span>Export CSV</span>
              </button>
            )}
          </div>

          {!data || data.records.length === 0 ? (
            <div className="mt-6 rounded-2xl border border-dashed border-[var(--border-control)] bg-[var(--surface)] p-8">
              <p className="text-base font-medium text-[var(--ink-primary)]">
                No milk records logged yet
              </p>
              <p className="mt-2 text-sm text-[var(--ink-secondary)]">
                Once you record daily totals here or through the Voice
                Assistant, every entry appears in this ledger.
              </p>
            </div>
          ) : (
            <div className="mt-4 pv-card divide-y divide-[var(--border-hairline)] px-6">
              {data.records.map((rec) => (
                <div
                  key={rec.id}
                  className="flex items-center justify-between gap-4 py-4"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/animals/${rec.animalId}`}
                        className="text-sm font-medium text-[var(--ink-primary)] hover:underline"
                      >
                        {rec.animalName}
                      </Link>
                      <span className="tag-stamp">{rec.animalTag}</span>
                      <span className="font-mono text-xs text-[var(--ink-muted)] tabular-nums">
                        {formatLongDate(rec.recordDate)}
                      </span>
                    </div>
                    {rec.notes && (
                      <p className="mt-1 text-xs text-[var(--ink-secondary)]">
                        {rec.notes}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-4 shrink-0">
                    <span className="font-mono text-base font-medium text-[var(--ink-primary)] tabular-nums">
                      {formatLitres(rec.quantityLitres)}{" "}
                      <span className="font-sans text-xs font-normal text-[var(--ink-muted)]">
                        L
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(rec)}
                      aria-label={`Delete milk record for ${rec.animalName} on ${rec.recordDate}`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--ink-muted)] transition-colors duration-150 hover:bg-[var(--surface-raised)] hover:text-[var(--negative)]"
                    >
                      <Trash2 className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      <MilkDuplicateDialog
        existingRecord={duplicateRecord}
        newLitres={Number(quantityLitres) || 0}
        busy={saving}
        onReplace={() => void submitEntry(true)}
        onCancel={() => setDuplicateRecord(null)}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete milk entry?"
        description={
          deleteTarget
            ? `Remove the ${formatLitres(deleteTarget.quantityLitres)} L entry for ${deleteTarget.animalName} on ${formatLongDate(deleteTarget.recordDate)}?`
            : ""
        }
        confirmLabel="Delete entry"
        tone="danger"
        busy={deleting}
        onConfirm={() => void handleDeleteRecord()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
