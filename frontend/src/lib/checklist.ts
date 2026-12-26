import type { Region, Species } from "@/api";

/** What `GET /checklists/{region}` answers: the species reported in a continent, a country or a region of one. */
export type Checklist = {
  continent: string;
  region: Region | null; // null for a whole continent
  /** In taxonomic order. `rare`: hardly ever reported there, so not one to count as missing. */
  species: { species: Species; rare: boolean; photos: number; cover_photo_id: number | null }[];
  /** How many more were reported there that the species list doesn't have. */
  unlisted: number;
};

/** As the API names them. */
export const CONTINENTS = [
  "Africa",
  "Antarctica",
  "Asia",
  "Europe",
  "North America",
  "Oceania",
  "South America",
] as const;
