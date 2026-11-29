"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Search, ShieldAlert, Trash2 } from "lucide-react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { formatLongDate, getTodayISO } from "@/lib/dates";
import {
  HEALTH_CATEGORIES,
  type Animal,
  type HealthCategory,
  type HealthRecord,
} from "@/types/animal";

export default function HealthLedgerPage() {
  const [records, setRecords] = useState<HealthRecord[]>([]);
  const [animals, setAnimals] = useState<Animal[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filterAnimal, setFilterAnimal] = useState("all");
  const [filterCategory, setFilterCategory] = useState("All");

  // New health record form
  const [animalId, setAnimalId] = useState("");
  const [recordDate, setRecordDate] = useState(getTodayISO());
  const [category, setCategory] =
    useState<HealthCategory>("General Observation");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [vetName, setVetName] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<HealthRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set("search", search.trim());
      if (filterAnimal !== "all") params.set("animalId", filterAnimal);
      if (filterCategory !== "All") params.set("category", filterCategory);

      const [recRes, animalsRes] = await Promise.all([
        fetch(`/api/health-records?${params.toString()}`, {
          cache: "no-store",
        }),
        fetch("/api/animals", { cache: "no-store" }),
      ]);
      const recJson = (await recRes.json()) as { records?: HealthRecord[] };
      const animalsJson = (await animalsRes.json()) as { animals?: Animal[] };
      setRecords(recJson.records ?? []);
      const list = animalsJson.animals ?? [];
      setAnimals(list);
      setAnimalId((prev) => (prev ? prev : list[0] ? String(list[0].id) : ""));
    } finally {
      setLoading(false);
    }
  }, [filterAnimal, filterCategory, search]);

  useEffect(() => {
    const t = window.setTimeout(() => void loadData(), 160);
    return () => window.clearTimeout(t);
  }, [loadData]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/health-records", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          animalId: Number(animalId),
          recordDate,
          category,
          title: title.trim() || description.trim().slice(0, 72),
          description: description.trim(),
          vetName: vetName.trim() || null,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || "Could not save note.");
      setTitle("");
      setDescription("");
      setVetName("");
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await fetch(`/api/health-records?id=${deleteTarget.id}`, {
        method: "DELETE",
      });
      setDeleteTarget(null);
      await loadData();
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="page-enter mx-auto max-w-[1320px] px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
      <header className="border-b border-[var(--border-hairline)] pb-6">
        <p className="meta-label">Health ledger</p>
        <h1 className="display-page mt-1">Health observations</h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[var(--ink-secondary)]">
          Keep a dated medical record for every animal so veterinarians have
          accurate symptoms and timelines. PashuVaani records your observations
          and never invents diagnoses or prescriptions.
        </p>
      </header>

      {/* Search & Filter Bar */}
      <search className="flex flex-col gap-3 md:flex-row md:items-center">
        <div className="relative flex-1 min-w-0 md:max-w-md">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]"
            strokeWidth={1.5}
            aria-hidden="true"
          />
          <input
            type="search"
            name="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search symptoms, notes, or animal"
            aria-label="Search health records"
            autoCorrect="off"
            spellCheck={false}
            className="pv-input pl-10"
          />
        </div>

        <select
          aria-label="Filter by animal"
          value={filterAnimal}
          onChange={(e) => setFilterAnimal(e.target.value)}
          className="pv-input md:w-52 shrink-0"
        >
          <option value="all">All animals</option>
          {animals.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name} ({a.tagNumber})
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by category"
          value={filterCategory}
          onChange={(e) => setFilterCategory(e.target.value)}
          className="pv-input md:w-56 shrink-0"
        >
          <option value="All">All categories</option>
          {HEALTH_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </search>

      <div className="grid gap-8 lg:grid-cols-12 items-start">
        {/* Health Journal Stream */}
        <div className="lg:col-span-8">
          {loading ? (
            <div className="h-72 rounded-2xl bg-[var(--surface-raised)]" />
          ) : records.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--border-control)] bg-[var(--surface)] p-8">
              <p className="text-lg font-medium text-[var(--ink-primary)]">
                No health notes recorded yet
              </p>
              <p className="mt-2 max-w-md text-sm text-[var(--ink-secondary)]">
                Log routine checkups, vaccinations, or symptoms on the right, or
                speak to the Voice Assistant.
              </p>
            </div>
          ) : (
            <div className="pv-card divide-y divide-[var(--border-hairline)] px-6">
              {records.map((rec) => (
                <article key={rec.id} className="py-5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/animals/${rec.animalId}`}
                        className="text-base font-medium text-[var(--ink-primary)] hover:underline"
                      >
                        {rec.animalName}
                      </Link>
                      <span className="tag-stamp">{rec.animalTag}</span>
                      <span className="inline-flex items-center gap-1.5 text-xs text-[var(--ink-muted)]">
                        <span
                          aria-hidden="true"
                          className={`h-1.5 w-1.5 rounded-full ${
                            rec.isSerious
                              ? "bg-[var(--negative)]"
                              : "bg-[var(--ink-muted)]"
                          }`}
                        />
                        <span
                          className={
                            rec.isSerious
                              ? "font-medium text-[var(--negative)]"
                              : undefined
                          }
                        >
                          {rec.category}
                        </span>
                      </span>
                    </div>

                    <div className="flex items-center gap-3">
                      <span className="font-mono text-xs text-[var(--ink-muted)] tabular-nums">
                        {formatLongDate(rec.recordDate)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(rec)}
                        aria-label={`Delete health note for ${rec.animalName}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--ink-muted)] transition-colors duration-150 hover:bg-[var(--surface-raised)] hover:text-[var(--negative)]"
                      >
                        <Trash2 className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <h2 className="text-sm font-medium text-[var(--ink-primary)]">
                    {rec.title}
                  </h2>
                  {rec.description !== rec.title && (
                    <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">
                      {rec.description}
                    </p>
                  )}
                  {rec.vetName && (
                    <p className="text-xs text-[var(--ink-muted)]">
                      Attending vet: {rec.vetName}
                    </p>
                  )}
                  {rec.isSerious && (
                    <div className="flex items-start gap-2.5 rounded-lg border border-[var(--negative)]/20 bg-[var(--negative-soft)] px-3 py-2.5 text-xs text-[var(--ink-primary)]">
                      <ShieldAlert
                        className="h-4 w-4 text-[var(--negative)] shrink-0 mt-0.5"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                      <span>
                        Serious or persistent symptoms noted. Please contact a
                        qualified local veterinarian for clinical examination.
                      </span>
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </div>

        {/* Log Observation Form */}
        <form
          onSubmit={handleCreate}
          className="lg:col-span-4 pv-card p-6 space-y-4"
        >
          <div>
            <p className="meta-label">New entry</p>
            <h2 className="section-heading mt-1">Log health note</h2>
          </div>

          {error && (
            <p role="alert" className="text-xs text-[var(--negative)]">
              {error}
            </p>
          )}

          <div>
            <label
              htmlFor="health-animal"
              className="block text-xs font-medium text-[var(--ink-secondary)] mb-1"
            >
              Animal *
            </label>
            <select
              id="health-animal"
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
                htmlFor="health-date"
                className="block text-xs font-medium text-[var(--ink-secondary)] mb-1"
              >
                Date *
              </label>
              <input
                id="health-date"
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
                htmlFor="health-category"
                className="block text-xs font-medium text-[var(--ink-secondary)] mb-1"
              >
                Category
              </label>
              <select
                id="health-category"
                name="category"
                value={category}
                onChange={(e) => setCategory(e.target.value as HealthCategory)}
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
              htmlFor="health-title"
              className="block text-xs font-medium text-[var(--ink-secondary)] mb-1"
            >
              Summary headline (optional)
            </label>
            <input
              id="health-title"
              name="title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Reduced morning appetite"
              className="pv-input"
            />
          </div>

          <div>
            <label
              htmlFor="health-desc"
              className="block text-xs font-medium text-[var(--ink-secondary)] mb-1"
            >
              Observation details *
            </label>
            <textarea
              id="health-desc"
              name="description"
              required
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe what you observed today"
              className="pv-input resize-y"
            />
          </div>

          <div>
            <label
              htmlFor="health-vet"
              className="block text-xs font-medium text-[var(--ink-secondary)] mb-1"
            >
              Veterinarian name (optional)
            </label>
            <input
              id="health-vet"
              name="vetName"
              value={vetName}
              onChange={(e) => setVetName(e.target.value)}
              placeholder="Dr. Patel"
              className="pv-input"
            />
          </div>

          <button
            type="submit"
            disabled={saving || !animalId}
            className="pv-btn-primary w-full"
          >
            {saving ? "Saving" : "Save health record"}
          </button>
        </form>
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete health record?"
        description={
          deleteTarget
            ? `Remove this ${deleteTarget.category.toLowerCase()} note for ${deleteTarget.animalName}?`
            : ""
        }
        confirmLabel="Delete record"
        tone="danger"
        busy={deleting}
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
