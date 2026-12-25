import type { Species } from "@/api";

/** One species reported to eBird around a position, with its latest sighting, from `GET /near`. */
export type Sighting = {
  /** `id` is null for a species that isn't in the list, as before the eBird species list is imported. */
  species: Omit<Species, "id"> & { id: number | null; ebird_code: string };
  photos: number;
  cover_photo_id: number | null;
  seen_on: string; // YYYY-MM-DD, the observer's day
  count: number | null;
  lat: number;
  lon: number;
  distance_km: number;
  hotspot: string | null;
  hotspot_id: string | null;
};

export const RADII = [10, 25, 50] as const;
export const DAYS = [7, 14, 30] as const;
export type Radius = (typeof RADII)[number];
export type Days = (typeof DAYS)[number];
export type Show = "all" | "missing" | "photographed";
export type Order = "nearest" | "latest";

/** What the tab shows, kept in the URL: `?lat=37.02&lon=-7.93&radius=10&days=7&show=missing&order=latest`. */
export type Near = {
  position: { lat: number; lon: number } | null;
  radius: Radius;
  days: Days;
  show: Show;
  order: Order;
};

export const DEFAULTS: Near = { position: null, radius: 25, days: 14, show: "all", order: "nearest" };

/** Two decimals, about a kilometre: all eBird gets, so all the address needs to say. */
export const roughly = (degrees: number) => Math.round(degrees * 100) / 100;

function coordinate(value: string | null, limit: number): number | null {
  const number = value === null || value.trim() === "" ? NaN : Number(value);
  return Math.abs(number) <= limit ? roughly(number) : null;
}

const oneOf = <T extends string | number>(options: readonly T[], value: string | null, fallback: T): T =>
  options.find((option) => String(option) === value) ?? fallback;

/** What these search params ask for; malformed values are ignored. */
export function readNear(params: URLSearchParams): Near {
  const lat = coordinate(params.get("lat"), 90);
  const lon = coordinate(params.get("lon"), 180);
  return {
    position: lat !== null && lon !== null ? { lat, lon } : null,
    radius: oneOf(RADII, params.get("radius"), DEFAULTS.radius),
    days: oneOf(DAYS, params.get("days"), DEFAULTS.days),
    show: oneOf<Show>(["all", "missing", "photographed"], params.get("show"), DEFAULTS.show),
    order: oneOf<Order>(["nearest", "latest"], params.get("order"), DEFAULTS.order),
  };
}

/** The search params for this; what is as usual is left out. */
export function writeNear({ position, ...rest }: Near): URLSearchParams {
  const params = new URLSearchParams();
  if (position) {
    params.set("lat", String(roughly(position.lat)));
    params.set("lon", String(roughly(position.lon)));
  }
  for (const key of ["radius", "days", "show", "order"] as const) {
    if (rest[key] !== DEFAULTS[key]) params.set(key, String(rest[key]));
  }
  return params;
}

/** The sightings to list: all of them, or only the species without or with a photo. They arrive nearest first. */
export function listed(sightings: Sighting[], { show, order }: Pick<Near, "show" | "order">): Sighting[] {
  const shown = sightings.filter(({ photos }) => show === "all" || photos > 0 === (show === "photographed"));
  return order === "latest" ? shown.toSorted((a, b) => b.seen_on.localeCompare(a.seen_on)) : shown;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** "today", "yesterday", "12 days ago", by the calendar. A day ahead of here (a sighting further east) is today. */
export function agoLabel(day: string, now = new Date()): string {
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.round((today - Date.parse(`${day}T00:00:00Z`)) / DAY_MS);
  if (days <= 0) return "today";
  return days === 1 ? "yesterday" : `${days} days ago`;
}

/** A spot on the map with everything reported there. */
export type Spot = { key: string; lat: number; lon: number; name: string; species: number; missing: number };

export function spots(sightings: Sighting[]): Spot[] {
  const found = new Map<string, Spot>();
  for (const { lat, lon, hotspot, photos } of sightings) {
    const key = `${lat},${lon}`;
    const spot = found.get(key) ?? { key, lat, lon, name: hotspot ?? "Not a hotspot", species: 0, missing: 0 };
    found.set(key, { ...spot, species: spot.species + 1, missing: spot.missing + (photos === 0 ? 1 : 0) });
  }
  return [...found.values()];
}
