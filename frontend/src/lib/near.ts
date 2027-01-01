import type { Species } from "@/api";

/** One species reported to eBird around a position, with its latest sighting, from `GET /near`. */
export type Sighting = {
  /** `id` is null for a species that isn't in the list, as before the list is loaded. */
  species: Omit<Species, "id"> & { id: number | null };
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

/** What `GET /near/sources` answers: whether this server can tell what was seen lately. */
export type Sources = { live: boolean };

/** What `GET /near/likely` answers: the species usually found around a position in a month, the most reported first. */
export type Likely = {
  /** `likely` is null for all of them where there are too few reports to say. */
  species: { species: Species; likely: Level | null; photos: number; cover_photo_id: number | null }[];
  /** How many more were reported there that the species list doesn't have. */
  unlisted: number;
};

/** How likely a species is, compared with the most reported one there. */
export const LEVELS = [
  { level: "very_likely", label: "Very likely" },
  { level: "likely", label: "Likely" },
  { level: "possible", label: "Possible" },
  { level: "rare", label: "Rarely reported" },
] as const;
export type Level = (typeof LEVELS)[number]["level"];

export const MONTHS = Array.from({ length: 12 }, (_, month) =>
  new Date(2000, month, 1).toLocaleDateString("en", { month: "long" }),
);

/** The distances to choose from, in kilometres (plan 0024): close together where it matters most. */
export const RADII = [1, 2, 3, 4, 5, 7, 10, 15, 20, 25, 30, 40, 50] as const;
export const DAYS = [7, 14, 30] as const;
export type Radius = (typeof RADII)[number];
export type Days = (typeof DAYS)[number];
const SHOWS = ["all", "missing", "photographed"] as const;
export type Show = (typeof SHOWS)[number];
export type Order = "nearest" | "latest";
export type View = "usual" | "lately";

/** What the tab shows, kept in the URL: `?lat=37.02&lon=-7.93&view=lately&radius=10&days=7&show=missing`. */
export type Near = {
  position: { lat: number; lon: number } | null;
  view: View;
  radius: Radius;
  month: number; // 1 to 12, for what is usual
  days: Days; // for what was seen lately
  show: Show;
  order: Order;
};

const DEFAULTS = { view: "usual", radius: 2, days: 14, show: "all", order: "nearest" } as const;

/** What the tab starts with: the usual species of this month. */
export const defaults = (): Near => ({ position: null, month: new Date().getMonth() + 1, ...DEFAULTS });

/** Two decimals, about a kilometre: all that is sent on, so all the address needs to say. */
export const roughly = (degrees: number) => Math.round(degrees * 100) / 100;

function coordinate(value: string | null, limit: number): number | null {
  const number = value === null || value.trim() === "" ? NaN : Number(value);
  return Math.abs(number) <= limit ? roughly(number) : null;
}

const oneOf = <T extends string | number>(options: readonly T[], value: string | null, fallback: T): T =>
  options.find((option) => String(option) === value) ?? fallback;

/** The distance to choose from that is nearest to the one asked for. */
function readRadius(value: string | null): Radius {
  const asked = value === null || value.trim() === "" ? NaN : Number(value);
  if (Number.isNaN(asked)) return DEFAULTS.radius;
  return RADII.reduce((best, radius) => (Math.abs(radius - asked) < Math.abs(best - asked) ? radius : best));
}

/** Which species to show, all of them unless the search params say otherwise. */
export const readShow = (params: URLSearchParams) => oneOf<Show>(SHOWS, params.get("show"), "all");

/** What these search params ask for; malformed values are ignored. */
export function readNear(params: URLSearchParams): Near {
  const lat = coordinate(params.get("lat"), 90);
  const lon = coordinate(params.get("lon"), 180);
  return {
    position: lat !== null && lon !== null ? { lat, lon } : null,
    view: oneOf<View>(["usual", "lately"], params.get("view"), DEFAULTS.view),
    month: oneOf(
      MONTHS.map((_, index) => index + 1),
      params.get("month"),
      defaults().month,
    ),
    radius: readRadius(params.get("radius")),
    days: oneOf(DAYS, params.get("days"), DEFAULTS.days),
    show: readShow(params),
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
  const usual = defaults();
  for (const key of ["view", "radius", "month", "days", "show", "order"] as const) {
    if (rest[key] !== usual[key]) params.set(key, String(rest[key]));
  }
  return params;
}

/** All of them, or only the species without or with a photo. */
export const filtered = <T extends { photos: number }>(rows: T[], show: Show): T[] =>
  rows.filter(({ photos }) => show === "all" || photos > 0 === (show === "photographed"));

/** The sightings to list. They arrive nearest first. */
export function listed(sightings: Sighting[], { show, order }: Pick<Near, "show" | "order">): Sighting[] {
  const shown = filtered(sightings, show);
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
