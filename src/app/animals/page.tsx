"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ArrowRight, Plus, Search } from "lucide-react";
import { formatAgeLabel, getAnimalPhotoUrl } from "@/lib/animal-media";
import { formatShortDate } from "@/lib/dates";
import { formatLitres } from "@/lib/format";
import { useAppLanguage } from "@/lib/app-language";
import { ANIMAL_SPECIES, type AnimalWithSummary } from "@/types/animal";

export default function AnimalsDirectoryPage() {
  const { t } = useAppLanguage();
  const [animals, setAnimals] = useState<AnimalWithSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [species, setSpecies] = useState<string>("All");

  const loadAnimals = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set("search", search.trim());
      if (species !== "All") params.set("species", species);
      const res = await fetch(`/api/animals?${params.toString()}`, {
        cache: "no-store",
      });
      const json = (await res.json()) as { animals?: AnimalWithSummary[] };
      setAnimals(json.animals ?? []);
    } finally {
      setLoading(false);
    }
  }, [search, species]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadAnimals();
    }, 180);
    return () => window.clearTimeout(timer);
  }, [loadAnimals]);

  return (
    <div className="page-enter mx-auto max-w-[1320px] px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
      {/* Page Header */}
      <header className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between border-b border-[var(--border-hairline)] pb-6">
        <div>
          <p className="meta-label">{t("Herd directory")}</p>
          <h1 className="display-page mt-1">{t("Registered animals")}</h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-[var(--ink-secondary)]">
            Each profile holds its own health journal, daily milk record, care
            schedule, and voice history.
          </p>
        </div>

        <Link href="/animals/new" className="pv-btn-primary self-start md:self-auto">
          <Plus className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
          <span>{t("{t("Register animal")}")}</span>
        </Link>
      </header>

      {/* Search & Species Filter */}
      <search className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="relative w-full md:max-w-sm">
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
            placeholder={t("Search name, tag, or breed")}
            aria-label={t("Search animals")}
            autoCorrect="off"
            spellCheck={false}
            className="pv-input pl-10"
          />
        </div>

        <div
          role="group"
          aria-label={t("Filter by species")}
          className="flex flex-wrap gap-2"
        >
          {["All", ...ANIMAL_SPECIES].map((sp) => {
            const active = species === sp;
            return (
              <button
                key={t(sp)}
                type="button"
                aria-pressed={active}
                onClick={() => setSpecies(sp)}
                className={`inline-flex h-9 items-center rounded-lg px-3 text-xs font-medium transition-colors duration-150 ${
                  active
                    ? "bg-[var(--accent)] text-[var(--accent-ink)]"
                    : "border border-[var(--border-control)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:bg-[var(--surface-raised)] hover:text-[var(--ink-primary)]"
                }`}
              >
                {sp}
              </button>
            );
          })}
        </div>
      </search>

      {/* Herd Grid */}
      {loading ? (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-96 rounded-2xl bg-[var(--surface-raised)]"
            />
          ))}
        </div>
      ) : animals.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--border-control)] bg-[var(--surface)] p-10 text-center">
          <p className="text-lg font-medium text-[var(--ink-primary)]">
            {t("{t("No matching animals found")}")}
          </p>
          <p className="mt-2 text-sm text-[var(--ink-secondary)]">
            {search || species !== "All"
              ? t("Try clearing your search or switching species filters.")
              : t("Register your first animal to begin tracking daily care.")}
          </p>
          <div className="mt-6 flex justify-center gap-3">
            {(search || species !== "All") && (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setSpecies("All");
                }}
                className="pv-btn-secondary"
              >
                {t("Reset filters")}
              </button>
            )}
            <Link href="/animals/new" className="pv-btn-primary">
              Register animal
            </Link>
          </div>
        </div>
      ) : (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {animals.map((animal, idx) => (
            <Link
              key={animal.id}
              href={`/animals/${animal.id}`}
              className="group pv-card flex flex-col overflow-hidden transition-colors duration-150 hover:border-[var(--border-strong)]"
            >
              <div className="relative aspect-[4/3] w-full overflow-hidden bg-[var(--surface-raised)]">
                <img
                  src={getAnimalPhotoUrl(animal.photoUrl, animal.species)}
                  alt={`${animal.name} (${animal.breed || animal.species})`}
                  fetchPriority={idx === 0 ? "high" : undefined}
                  loading={idx > 2 ? "lazy" : undefined}
                  className="h-full w-full object-cover"
                />
                <span className="tag-stamp absolute left-3 top-3 bg-[var(--surface)]/95">
                  {animal.tagNumber}
                </span>
              </div>

              <div className="flex flex-1 flex-col p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="text-xl font-medium leading-snug text-[var(--ink-primary)] truncate">
                      {animal.name}
                    </h2>
                    <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                      {animal.breed || animal.species} · {animal.species} ·{" "}
                      {animal.gender}
                    </p>
                  </div>
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border-hairline)] text-[var(--ink-muted)] transition-colors duration-150 group-hover:border-[var(--border-strong)] group-hover:text-[var(--ink-primary)]">
                    <ArrowRight className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                  </span>
                </div>

                {/* Data Strip */}
                <dl className="mt-5 grid grid-cols-3 gap-3 border-t border-[var(--border-hairline)] pt-4 text-xs">
                  <div>
                    <dt className="text-[var(--ink-muted)]">{t("Latest milk")}</dt>
                    <dd className="mt-1 font-mono text-sm font-medium text-[var(--ink-primary)] tabular-nums">
                      {animal.latestMilkLitres !== null
                        ? `${formatLitres(animal.latestMilkLitres)} L`
                        : "—"}
                    </dd>
                    {animal.latestMilkDate && (
                      <dd className="mt-0.5 text-xs text-[var(--ink-muted)]">
                        {formatShortDate(animal.latestMilkDate)}
                      </dd>
                    )}
                  </div>
                  <div>
                    <dt className="text-[var(--ink-muted)]">{t("Care tasks")}</dt>
                    <dd
                      className={`mt-1 flex items-center gap-1.5 text-sm font-medium tabular-nums ${
                        animal.overdueRemindersCount > 0
                          ? "text-[var(--negative)]"
                          : "text-[var(--ink-primary)]"
                      }`}
                    >
                      {animal.overdueRemindersCount > 0 && (
                        <span
                          aria-hidden="true"
                          className="h-1.5 w-1.5 rounded-full bg-[var(--negative)] shrink-0"
                        />
                      )}
                      <span>
                        {animal.pendingRemindersCount > 0
                          ? `${animal.pendingRemindersCount} ${t("pending")}`
                          : t("Clear")}
                      </span>
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[var(--ink-muted)]">{t("Age")}</dt>
                    <dd className="mt-1 text-sm font-medium text-[var(--ink-primary)] tabular-nums">
                      {formatAgeLabel(animal.ageMonths)}
                    </dd>
                  </div>
                </dl>

                {animal.latestHealthNote && (
                  <p className="mt-4 border-t border-[var(--border-hairline)] pt-3 text-xs text-[var(--ink-secondary)] line-clamp-1">
                    <span className="font-medium text-[var(--ink-primary)]">
                      {animal.latestHealthCategory}:
                    </span>{" "}
                    {animal.latestHealthNote}
                  </p>
                )}
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
