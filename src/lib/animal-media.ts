import type { AnimalSpecies } from "@/types/animal";

export const FARM_HERO_IMAGE = "/images/hero-farm.jpg";

export function getAnimalPhotoUrl(
  photoUrl: string | null | undefined,
  species: AnimalSpecies
): string {
  if (photoUrl && photoUrl.trim().length > 0) {
    return photoUrl.trim();
  }
  switch (species) {
    case "Cow":
      return "/images/gauri-gir.jpg";
    case "Buffalo":
      return "/images/buffalo-murrah.jpg";
    case "Goat":
    case "Sheep":
      return "/images/goat-dairy.jpg";
    default:
      return "/images/hero-farm.jpg";
  }
}

export function formatAgeLabel(ageMonths: number | null): string {
  if (ageMonths === null || ageMonths === undefined) return "Age not recorded";
  if (ageMonths < 12) return `${ageMonths} mo`;
  const years = Math.floor(ageMonths / 12);
  const rem = ageMonths % 12;
  if (rem === 0) return `${years} ${years === 1 ? "year" : "years"}`;
  return `${years}y ${rem}m`;
}
