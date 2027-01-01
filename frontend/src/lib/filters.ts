import { DATE_FORMAT, type SpeciesCount } from "@/api";

/**
 * The Catalogue's filters (plan 0008 §6), kept in the URL next to `?photo=`, so Back undoes a change and a link or
 * a reload keeps them: `?species=1,4&from=2026-01-01&to=2026-11-17&make=Nikon&model=Z%208&located=false&region=PT-11`.
 */
export type Filters = {
  species: number[];
  from: string | null; // YYYY-MM-DD, the day on the camera's clock
  to: string | null;
  undated: boolean; // only those without a date, `?dated=false`; never with `from` or `to`
  make: string | null;
  model: string | null;
  noCamera: boolean; // only those whose camera isn't known, `?has_camera=false`; never with `make` or `model`
  located: boolean | null;
  region: string | null; // an eBird code: a region, "PT-11", or a whole country, "PT"
};

export const NO_FILTERS: Filters = {
  species: [],
  from: null,
  to: null,
  undated: false,
  make: null,
  model: null,
  noCamera: false,
  located: null,
  region: null,
};

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const KEYS = ["species", "from", "to", "dated", "make", "model", "has_camera", "located", "region"] as const;

const day = (value: string | null) => (value !== null && DAY.test(value) ? value : null);

/** The filters in these search params; malformed values are ignored. */
export function readFilters(params: URLSearchParams): Filters {
  const species = (params.get("species") ?? "")
    .split(",")
    .filter((part) => /^\d+$/.test(part))
    .map(Number);
  const located = params.get("located");
  const from = day(params.get("from"));
  const to = day(params.get("to"));
  const make = params.get("make") || null;
  const model = params.get("model") || null;
  return {
    species: [...new Set(species)],
    from,
    to,
    undated: params.get("dated") === "false" && from === null && to === null,
    make,
    model,
    noCamera: params.get("has_camera") === "false" && make === null && model === null,
    located: located === "true" ? true : located === "false" ? false : null,
    region: params.get("region") || null,
  };
}

/** `params` with the filters replaced by these; anything else (the open photo) is kept. */
export function writeFilters(params: URLSearchParams, filters: Filters): URLSearchParams {
  const next = new URLSearchParams(params);
  for (const key of KEYS) next.delete(key);
  if (filters.species.length > 0) next.set("species", filters.species.join(","));
  if (filters.from) next.set("from", filters.from);
  if (filters.to) next.set("to", filters.to);
  if (filters.undated) next.set("dated", "false");
  if (filters.make) next.set("make", filters.make);
  if (filters.model) next.set("model", filters.model);
  if (filters.noCamera) next.set("has_camera", "false");
  if (filters.located !== null) next.set("located", String(filters.located));
  if (filters.region) next.set("region", filters.region);
  return next;
}

/** The API's query parameters for these filters, as `?…`, or "" when there are none. */
export function apiQuery(filters: Filters): string {
  const query = new URLSearchParams();
  for (const id of filters.species) query.append("species_id", String(id));
  if (filters.from) query.set("date_from", filters.from);
  if (filters.to) query.set("date_to", filters.to);
  if (filters.undated) query.set("dated", "false");
  if (filters.make) query.set("camera_make", filters.make);
  if (filters.model) query.set("camera_model", filters.model);
  if (filters.noCamera) query.set("has_camera", "false");
  if (filters.located !== null) query.set("located", String(filters.located));
  if (filters.region) query.set("region", filters.region);
  const text = query.toString();
  return text ? `?${text}` : "";
}

export const hasFilters = (filters: Filters) => apiQuery(filters) !== "";

/** The Catalogue's address with these filters. */
export const catalogueLink = (filters: Partial<Filters>) =>
  `/catalogue?${writeFilters(new URLSearchParams(), { ...NO_FILTERS, ...filters }).toString()}`;

/** "14 Nov 2026" for a YYYY-MM-DD day, in the browser's language. */
export const dayLabel = (value: string) => new Date(`${value}T00:00:00`).toLocaleDateString(undefined, DATE_FORMAT);

/** When a species or a place was photographed: one day, the first and the last, or null without dates. */
export function daysLabel({ first_day: first, last_day: last }: Pick<SpeciesCount, "first_day" | "last_day">) {
  if (!first || !last) return null;
  return first === last ? dayLabel(first) : `${dayLabel(first)} – ${dayLabel(last)}`;
}

/** What the date filter's button says. */
export function dateLabel({ from, to, undated }: Pick<Filters, "from" | "to" | "undated">): string {
  if (undated) return "Without a date";
  if (from && to) return from === to ? dayLabel(from) : `${dayLabel(from)} – ${dayLabel(to)}`;
  if (from) return `From ${dayLabel(from)}`;
  if (to) return `Until ${dayLabel(to)}`;
  return "Any date";
}

/** YYYY-MM-DD of a local date. */
export const isoDay = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
