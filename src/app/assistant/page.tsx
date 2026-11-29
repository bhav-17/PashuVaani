"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { VoiceAssistantPanel } from "@/components/VoiceAssistantPanel";
import { getAnimalPhotoUrl } from "@/lib/animal-media";
import { normalizeLanguageCode } from "@/lib/languages";
import type { Animal, LanguageCode } from "@/types/animal";

function AssistantStudioContent() {
  const searchParams = useSearchParams();
  const initialAnimalIdParam = searchParams.get("animalId");
  const parsedParamId =
    initialAnimalIdParam && /^\d+$/.test(initialAnimalIdParam)
      ? Number.parseInt(initialAnimalIdParam, 10)
      : null;

  const [animals, setAnimals] = useState<Animal[]>([]);
  const [selectedOverride, setSelectedOverride] = useState<
    number | null | "unset"
  >("unset");
  const [defaultLanguage, setDefaultLanguage] = useState<LanguageCode>("en");

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch("/api/animals", { cache: "no-store" }),
      fetch("/api/settings", { cache: "no-store" }),
    ])
      .then(async ([animalsRes, settingsRes]) => {
        if (!active) return;
        if (animalsRes.ok) {
          const json = (await animalsRes.json()) as { animals?: Animal[] };
          setAnimals(json.animals ?? []);
        }
        if (settingsRes.ok) {
          const s = (await settingsRes.json()) as {
            defaultLanguage?: LanguageCode;
          };
          setDefaultLanguage(normalizeLanguageCode(s.defaultLanguage));
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const focusAnimalId =
    selectedOverride === "unset" ? parsedParamId : selectedOverride;

  const focusAnimal = animals.find((a) => a.id === focusAnimalId) ?? null;

  return (
    <div className="page-enter mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
      <header className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="meta-label">Voice assistant</p>
          <h1 className="display-page mt-1">
            {focusAnimal
              ? `Speaking about ${focusAnimal.name}`
              : "Speak to your farm ledger"}
          </h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-[var(--ink-secondary)]">
            {focusAnimal
              ? `Focused on ${focusAnimal.name} (${focusAnimal.tagNumber} · ${focusAnimal.breed || focusAnimal.species}). Speak naturally without repeating the name, or mention any other animal.`
              : "Log observations, record daily milk, schedule reminders, or recall past entries by voice. Every new record waits for your confirmation before saving."}
          </p>
        </div>

        {/* Animal Context Focus Selector */}
        {animals.length > 0 && (
          <div
            role="group"
            aria-label="Focus animal context"
            className="flex flex-wrap items-center gap-2"
          >
            <button
              type="button"
              aria-pressed={focusAnimalId === null}
              onClick={() => setSelectedOverride(null)}
              className={`inline-flex h-9 items-center rounded-lg px-3 text-xs font-medium transition-colors duration-150 ${
                focusAnimalId === null
                  ? "bg-[var(--accent)] text-[var(--accent-ink)]"
                  : "border border-[var(--border-control)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:bg-[var(--surface-raised)] hover:text-[var(--ink-primary)]"
              }`}
            >
              Whole herd
            </button>
            {animals.map((a) => {
              const selected = focusAnimalId === a.id;
              return (
                <button
                  key={a.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setSelectedOverride(selected ? null : a.id)}
                  className={`inline-flex h-9 items-center gap-2 rounded-lg pl-1.5 pr-3 text-xs font-medium transition-colors duration-150 ${
                    selected
                      ? "bg-[var(--accent)] text-[var(--accent-ink)]"
                      : "border border-[var(--border-control)] bg-[var(--surface)] text-[var(--ink-primary)] hover:bg-[var(--surface-raised)]"
                  }`}
                >
                  <img
                    src={getAnimalPhotoUrl(a.photoUrl, a.species)}
                    alt=""
                    className="h-6 w-6 rounded-md object-cover"
                  />
                  <span>{a.name}</span>
                </button>
              );
            })}
          </div>
        )}
      </header>

      <VoiceAssistantPanel
        key={defaultLanguage}
        focusAnimal={focusAnimal}
        variant="immersive"
        initialLanguage={defaultLanguage}
      />

      {/* Quiet Operating Principles */}
      <section className="grid gap-6 border-t border-[var(--border-hairline)] pt-8 sm:grid-cols-3 text-xs leading-relaxed text-[var(--ink-secondary)]">
        <div>
          <p className="font-medium text-[var(--ink-primary)]">
            Grounded in your records
          </p>
          <p className="mt-1">
            Answers cite exact saved entries and tell you plainly when more days
            of data are needed to judge a trend.
          </p>
        </div>
        <div>
          <p className="font-medium text-[var(--ink-primary)]">
            Confirmation before saving
          </p>
          <p className="mt-1">
            Spoken health notes, milk yields, and reminders are shown clearly so
            you can review or edit before anything is saved.
          </p>
        </div>
        <div>
          <p className="font-medium text-[var(--ink-primary)]">
            Veterinary care first
          </p>
          <p className="mt-1">
            PashuVaani helps you track symptoms accurately and encourages timely
            veterinary attention without prescribing medication.
          </p>
        </div>
      </section>
    </div>
  );
}

export default function AssistantPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8 py-8">
          <div className="h-[460px] rounded-2xl bg-[var(--surface-raised)]" />
        </div>
      }
    >
      <AssistantStudioContent />
    </Suspense>
  );
}
