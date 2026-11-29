"use client";

import { useEffect, useId, useRef, useState } from "react";
import { X } from "lucide-react";
import { AnimalPhotoUploader } from "@/components/AnimalPhotoUploader";
import { closeDialogWithExit } from "@/components/ConfirmDialog";
import { getAnimalPhotoUrl } from "@/lib/animal-media";
import {
  ANIMAL_GENDERS,
  ANIMAL_SPECIES,
  type Animal,
  type AnimalGender,
  type AnimalSpecies,
} from "@/types/animal";

interface EditAnimalDialogProps {
  open: boolean;
  animal: Animal;
  onSaved: (updated: Animal) => void;
  onClose: () => void;
}

export function EditAnimalDialog({
  open,
  animal,
  onSaved,
  onClose,
}: EditAnimalDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const idPrefix = useId();
  const titleId = `${idPrefix}-title`;

  const [name, setName] = useState(animal.name);
  const [tagNumber, setTagNumber] = useState(animal.tagNumber);
  const [species, setSpecies] = useState<AnimalSpecies>(animal.species);
  const [breed, setBreed] = useState(animal.breed);
  const [gender, setGender] = useState<AnimalGender>(animal.gender);
  const [ageMonths, setAgeMonths] = useState(
    animal.ageMonths !== null ? String(animal.ageMonths) : ""
  );
  const [weightKg, setWeightKg] = useState(
    animal.weightKg !== null ? String(animal.weightKg) : ""
  );
  const [dateOfBirth, setDateOfBirth] = useState(animal.dateOfBirth ?? "");
  const [photoUrl, setPhotoUrl] = useState(animal.photoUrl ?? "");
  const [notes, setNotes] = useState(animal.notes ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.removeAttribute("data-closing");
      dialog.showModal();
    } else if (!open && dialog.open) {
      void closeDialogWithExit(dialog);
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const handleCancel = (e: Event) => {
      e.preventDefault();
      if (!saving) onClose();
    };
    dialog.addEventListener("cancel", handleCancel);
    return () => dialog.removeEventListener("cancel", handleCancel);
  }, [onClose, saving]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/animals/${animal.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          tagNumber: tagNumber.trim().toUpperCase(),
          species,
          breed: breed.trim(),
          gender,
          ageMonths: ageMonths ? Number(ageMonths) : null,
          weightKg: weightKg ? Number(weightKg) : null,
          dateOfBirth: dateOfBirth || null,
          photoUrl: photoUrl.trim() || null,
          notes: notes.trim() || null,
        }),
      });
      const json = (await res.json()) as { animal?: Animal; error?: string };
      if (!res.ok || !json.animal) {
        throw new Error(json.error || "Could not update animal profile.");
      }
      onSaved(json.animal);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Update failed.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className="pv-dialog max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="p-6 space-y-6">
        <div className="flex items-start justify-between gap-4 border-b border-[var(--border-hairline)] pb-4">
          <div>
            <p className="meta-label">Update profile</p>
            <h1
              id={titleId}
              className="mt-1 text-2xl font-medium leading-tight text-[var(--ink-primary)]"
            >
              Edit {animal.name}
            </h1>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close edit dialog"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-control)] text-[var(--ink-secondary)] transition-colors duration-150 hover:bg-[var(--surface-raised)] hover:text-[var(--ink-primary)]"
          >
            <X className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
          </button>
        </div>

        {error && (
          <p
            role="alert"
            className="rounded-lg bg-[var(--negative-soft)] px-4 py-3 text-sm text-[var(--negative)]"
          >
            {error}
          </p>
        )}

        <div className="flex flex-col sm:flex-row gap-4 items-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-page)] p-4">
          <img
            src={getAnimalPhotoUrl(photoUrl, species)}
            alt={name || animal.name}
            className="h-24 w-28 rounded-lg object-cover shrink-0"
          />
          <div className="w-full min-w-0">
            <p className="text-xs font-medium text-[var(--ink-secondary)] mb-2">
              Profile photo
            </p>
            <AnimalPhotoUploader value={photoUrl} onChange={setPhotoUrl} />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor={`${idPrefix}-name`}
              className="block text-xs font-medium text-[var(--ink-secondary)] mb-1"
            >
              Name *
            </label>
            <input
              id={`${idPrefix}-name`}
              name="name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="pv-input"
            />
          </div>
          <div>
            <label
              htmlFor={`${idPrefix}-tag`}
              className="block text-xs font-medium text-[var(--ink-secondary)] mb-1"
            >
              Tag number *
            </label>
            <input
              id={`${idPrefix}-tag`}
              name="tagNumber"
              required
              autoCorrect="off"
              spellCheck={false}
              value={tagNumber}
              onChange={(e) => setTagNumber(e.target.value.toUpperCase())}
              className="pv-input font-mono uppercase"
            />
          </div>
          <div>
            <label
              htmlFor={`${idPrefix}-species`}
              className="block text-xs font-medium text-[var(--ink-secondary)] mb-1"
            >
              Species
            </label>
            <select
              id={`${idPrefix}-species`}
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
              htmlFor={`${idPrefix}-breed`}
              className="block text-xs font-medium text-[var(--ink-secondary)] mb-1"
            >
              Breed
            </label>
            <input
              id={`${idPrefix}-breed`}
              name="breed"
              value={breed}
              onChange={(e) => setBreed(e.target.value)}
              className="pv-input"
            />
          </div>
          <div>
            <label
              htmlFor={`${idPrefix}-gender`}
              className="block text-xs font-medium text-[var(--ink-secondary)] mb-1"
            >
              Gender
            </label>
            <select
              id={`${idPrefix}-gender`}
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
              htmlFor={`${idPrefix}-age`}
              className="block text-xs font-medium text-[var(--ink-secondary)] mb-1"
            >
              Age (months)
            </label>
            <input
              id={`${idPrefix}-age`}
              name="ageMonths"
              type="number"
              inputMode="numeric"
              min={0}
              max={400}
              value={ageMonths}
              onChange={(e) => setAgeMonths(e.target.value)}
              className="pv-input tabular-nums"
            />
          </div>
          <div>
            <label
              htmlFor={`${idPrefix}-weight`}
              className="block text-xs font-medium text-[var(--ink-secondary)] mb-1"
            >
              Weight (kg)
            </label>
            <input
              id={`${idPrefix}-weight`}
              name="weightKg"
              type="number"
              inputMode="decimal"
              step="0.5"
              min={1}
              value={weightKg}
              onChange={(e) => setWeightKg(e.target.value)}
              className="pv-input tabular-nums"
            />
          </div>
          <div>
            <label
              htmlFor={`${idPrefix}-dob`}
              className="block text-xs font-medium text-[var(--ink-secondary)] mb-1"
            >
              Date of birth
            </label>
            <input
              id={`${idPrefix}-dob`}
              name="dateOfBirth"
              type="date"
              value={dateOfBirth}
              onChange={(e) => setDateOfBirth(e.target.value)}
              className="pv-input tabular-nums"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor={`${idPrefix}-notes`}
            className="block text-xs font-medium text-[var(--ink-secondary)] mb-1"
          >
            Notes
          </label>
          <textarea
            id={`${idPrefix}-notes`}
            name="notes"
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="pv-input resize-y"
          />
        </div>

        <div className="flex flex-wrap justify-end gap-3 border-t border-[var(--border-hairline)] pt-4">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="pv-btn-secondary"
          >
            Cancel
          </button>
          <button type="submit" disabled={saving} className="pv-btn-primary">
            {saving ? "Saving" : "Save changes"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
