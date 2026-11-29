"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowLeft } from "lucide-react";
import { AnimalPhotoUploader } from "@/components/AnimalPhotoUploader";
import { getAnimalPhotoUrl } from "@/lib/animal-media";
import {
  ANIMAL_GENDERS,
  ANIMAL_SPECIES,
  type AnimalGender,
  type AnimalSpecies,
} from "@/types/animal";

export default function NewAnimalPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [tagNumber, setTagNumber] = useState("");
  const [species, setSpecies] = useState<AnimalSpecies>("Cow");
  const [breed, setBreed] = useState("");
  const [gender, setGender] = useState<AnimalGender>("Female");
  const [ageMonths, setAgeMonths] = useState("");
  const [weightKg, setWeightKg] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [photoUrl, setPhotoUrl] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const previewPhoto = getAnimalPhotoUrl(photoUrl, species);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      const res = await fetch("/api/animals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          tagNumber,
          species,
          breed,
          gender,
          ageMonths: ageMonths ? Number(ageMonths) : null,
          weightKg: weightKg ? Number(weightKg) : null,
          dateOfBirth: dateOfBirth || null,
          photoUrl: photoUrl.trim() || null,
          notes: notes.trim() || null,
        }),
      });
      const json = (await res.json()) as {
        animal?: { id: number };
        error?: string;
      };
      if (!res.ok || !json.animal) {
        throw new Error(json.error || "Could not register animal.");
      }
      router.push(`/animals/${json.animal.id}`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to register animal."
      );
      setSubmitting(false);
    }
  };

  return (
    <div className="page-enter mx-auto max-w-[1120px] px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
      <Link
        href="/animals"
        className="inline-flex items-center gap-2 text-xs font-medium text-[var(--ink-muted)] transition-colors duration-150 hover:text-[var(--ink-primary)]"
      >
        <ArrowLeft className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
        <span>Back to herd directory</span>
      </Link>

      <header className="mt-4 border-b border-[var(--border-hairline)] pb-6">
        <p className="meta-label">New registration</p>
        <h1 className="display-page mt-1">Register an animal</h1>
      </header>

      <div className="mt-8 grid gap-8 lg:grid-cols-12 items-start">
        {/* Identity Preview */}
        <aside className="lg:col-span-4 space-y-4">
          <div className="pv-card overflow-hidden">
            <div className="aspect-[4/3] w-full overflow-hidden bg-[var(--surface-raised)]">
              <img
                src={previewPhoto}
                alt={name || `${species} preview`}
                className="h-full w-full object-cover"
              />
            </div>
            <div className="p-5">
              <span className="tag-stamp">
                {tagNumber.trim().toUpperCase() || "TAG-000"}
              </span>
              <p className="mt-2 text-xl font-medium text-[var(--ink-primary)]">
                {name.trim() || "Animal name"}
              </p>
              <p className="mt-1 text-xs text-[var(--ink-muted)]">
                {breed.trim() || species} · {species} · {gender}
              </p>
            </div>
          </div>
          <p className="text-xs leading-relaxed text-[var(--ink-muted)]">
            A species portrait is applied automatically unless you upload a
            photo or enter an image path.
          </p>
        </aside>

        {/* Registration Form */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-8 pv-card p-6 space-y-6"
        >
          {error && (
            <div
              role="alert"
              className="rounded-lg bg-[var(--negative-soft)] px-4 py-3 text-sm text-[var(--negative)]"
            >
              {error}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="animal-name"
                className="block text-xs font-medium text-[var(--ink-secondary)] mb-1"
              >
                Animal name *
              </label>
              <input
                id="animal-name"
                name="name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Lakshmi"
                className="pv-input"
              />
            </div>

            <div>
              <label
                htmlFor="animal-tag"
                className="block text-xs font-medium text-[var(--ink-secondary)] mb-1"
              >
                Ear tag / ID *
              </label>
              <input
                id="animal-tag"
                name="tagNumber"
                required
                autoCorrect="off"
                spellCheck={false}
                value={tagNumber}
                onChange={(e) => setTagNumber(e.target.value.toUpperCase())}
                placeholder="COW-002"
                className="pv-input font-mono uppercase"
              />
            </div>

            <div>
              <label
                htmlFor="animal-species"
                className="block text-xs font-medium text-[var(--ink-secondary)] mb-1"
              >
                Species *
              </label>
              <select
                id="animal-species"
                name="species"
                value={species}
                onChange={(e) => setSpecies(e.target.value as AnimalSpecies)}
                className="pv-input"
              >
                {ANIMAL_SPECIES.map((sp) => (
                  <option key={sp} value={sp}>
                    {sp}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="animal-breed"
                className="block text-xs font-medium text-[var(--ink-secondary)] mb-1"
              >
                Breed
              </label>
              <input
                id="animal-breed"
                name="breed"
                value={breed}
                onChange={(e) => setBreed(e.target.value)}
                placeholder="Gir, Sahiwal, Murrah, Jamunapari"
                className="pv-input"
              />
            </div>

            <div>
              <label
                htmlFor="animal-gender"
                className="block text-xs font-medium text-[var(--ink-secondary)] mb-1"
              >
                Gender
              </label>
              <select
                id="animal-gender"
                name="gender"
                value={gender}
                onChange={(e) => setGender(e.target.value as AnimalGender)}
                className="pv-input"
              >
                {ANIMAL_GENDERS.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="animal-age"
                className="block text-xs font-medium text-[var(--ink-secondary)] mb-1"
              >
                Age (months)
              </label>
              <input
                id="animal-age"
                name="ageMonths"
                type="number"
                inputMode="numeric"
                min={0}
                max={400}
                value={ageMonths}
                onChange={(e) => setAgeMonths(e.target.value)}
                placeholder="36"
                className="pv-input tabular-nums"
              />
            </div>

            <div>
              <label
                htmlFor="animal-weight"
                className="block text-xs font-medium text-[var(--ink-secondary)] mb-1"
              >
                Weight (kg)
              </label>
              <input
                id="animal-weight"
                name="weightKg"
                type="number"
                inputMode="decimal"
                step="0.5"
                min={1}
                value={weightKg}
                onChange={(e) => setWeightKg(e.target.value)}
                placeholder="390"
                className="pv-input tabular-nums"
              />
            </div>

            <div>
              <label
                htmlFor="animal-dob"
                className="block text-xs font-medium text-[var(--ink-secondary)] mb-1"
              >
                Date of birth (optional)
              </label>
              <input
                id="animal-dob"
                name="dateOfBirth"
                type="date"
                value={dateOfBirth}
                onChange={(e) => setDateOfBirth(e.target.value)}
                className="pv-input tabular-nums"
              />
            </div>
          </div>

          <div>
            <p className="block text-xs font-medium text-[var(--ink-secondary)] mb-2">
              Animal photo (camera, gallery, or path)
            </p>
            <AnimalPhotoUploader value={photoUrl} onChange={setPhotoUrl} />
          </div>

          <div>
            <label
              htmlFor="animal-notes"
              className="block text-xs font-medium text-[var(--ink-secondary)] mb-1"
            >
              Notes and distinguishing traits
            </label>
            <textarea
              id="animal-notes"
              name="notes"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Calving history, temperament, feeding notes"
              className="pv-input resize-y"
            />
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3 border-t border-[var(--border-hairline)] pt-4">
            <Link href="/animals" className="pv-btn-secondary">
              Cancel
            </Link>
            <button type="submit" disabled={submitting} className="pv-btn-primary">
              {submitting ? "Registering" : "Register animal"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
