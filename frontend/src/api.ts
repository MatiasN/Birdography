import { BASE } from "@/base";

export type PhotoFile = {
  kind: "original" | "preview" | "thumbnail";
  url: string;
  format: string;
  is_raw: boolean;
  size_bytes: number;
  width: number | null;
  height: number | null;
};

/** A species as photos carry it; `/species` returns these fields and a few more (family, order). */
export type Species = {
  id: number;
  scientific_name: string;
  name_en: string | null;
  /** The American name where it differs: found by the searches, never shown. */
  name_en_us?: string | null;
  name_pt: string | null;
  /** The eBird code; null for a species added by hand, and for a few of the list. */
  ebird_code?: string | null;
  /** The place in the species list; null for a species added by hand, which can be merged into one of the list. */
  taxon_order?: number | null;
};

/** A species' full record, from `/species/{id}`. */
export type SpeciesRecord = Species & { family: string | null; order_name: string | null };

/** Which of a species' names comes first, a profile setting (plan 0009 D16). */
export type NameLanguage = "en" | "pt" | "sci";

const NAME_ORDER: Record<NameLanguage, (keyof Species)[]> = {
  en: ["name_en", "name_pt", "scientific_name"],
  pt: ["name_pt", "name_en", "scientific_name"],
  sci: ["scientific_name", "name_en", "name_pt"],
};

const names = (species: Species, language: NameLanguage) =>
  NAME_ORDER[language]
    .map((key) => species[key])
    .filter((name): name is string => typeof name === "string" && name !== "");

/** The name shown for a species: the one in `language`, else the next one there is. */
export const speciesName = (species: Species, language: NameLanguage = "en") => names(species, language)[0];

/** The other names, for a second line: "Garça-real · Ardea cinerea". */
export const speciesOtherNames = (species: Species, language: NameLanguage = "en") =>
  names(species, language).slice(1).join(" · ");

/** A region of a country (a district, state or province), or a country that has none, under its eBird code. */
export type Region = { code: string; name: string; country_code: string; country: string; continent: string };

/** A place where the user takes photos, made from the photos' positions; without a name until the user gives one. */
export type Place = { id: number; name: string | null; lat: number; lon: number; region: Region | null };

export const placeName = (place: Pick<Place, "name">) => place.name ?? "Unnamed place";

export type Photo = {
  id: number;
  uploaded_at: string;
  taken_at: string | null;
  taken_at_local: string | null;
  taken_offset_minutes: number | null;
  taken_at_manual: boolean;
  /** False when only the day is known; `taken_at_local` then says 12:00, which isn't shown. */
  taken_time_known: boolean;
  camera: string | null;
  camera_make: string | null;
  camera_model: string | null;
  /** The user named it, not the file. */
  camera_manual: boolean;
  lens: string | null;
  iso: number | null;
  shutter_seconds: number | null;
  aperture: number | null;
  focal_length_mm: number | null;
  lat: number | null;
  lon: number | null;
  point_manual: boolean;
  /** Worked out from the position; null without one, and out at sea. */
  region: Region | null;
  species: Species[];
  /** The ids of those in `species` that this photo is the user's favourite of: their picture (plan 0021). */
  favourite_of: number[];
  /** Saved into the file by an editor such as Lightroom, without those that name one of `species`. */
  keywords: string[];
  location_id: number | null;
  /** The place it belongs to; null without a position, or taken out of its place. */
  location: Pick<Place, "id" | "name"> | null;
  files: PhotoFile[];
};

/** The photo detail's title: its first species, or a plain one while it has none. */
export const photoTitle = (photo: Photo, language: NameLanguage = "en") =>
  photo.species[0] ? speciesName(photo.species[0], language) : "Photo details";

/** One of the user's cameras, from /photos/cameras. */
export type Camera = { make: string | null; model: string | null; photos: number };

/** "Nikon Z 8", or the half there is. */
export const cameraName = (make: string | null, model: string | null) => [make, model].filter(Boolean).join(" ");

/** A region the user has photos in, from /photos/regions. */
export type RegionCount = { region: Region; photos: number };

/** "Lisboa, Portugal", or just the country when that is all there is. */
export const regionName = (region: Region) =>
  region.code === region.country_code ? region.country : `${region.name}, ${region.country}`;

/** A species the user has photographed, from /photos/species: how often, its picture (the favourite, else the newest), and when. */
export type SpeciesCount = {
  species: Species;
  photos: number;
  cover_photo_id: number;
  first_day: string | null; // YYYY-MM-DD, on the camera's clock
  last_day: string | null;
};

/** A place with the photos taken there, from /photos/locations. */
export type PlaceCount = Omit<SpeciesCount, "species"> & { location: Place; species: number };

/** "1 photo", "12 photos". */
export const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

/** How many photos a filter matches and how many species they show, from /photos/summary. */
export type Summary = { photos: number; species: number };

/** What all the user's photos add up to, from /stats; `places` are those with photos. */
export type Stats = Summary & {
  places: number;
  undated: Summary; // in no year: photos without a date, and species with no dated photo
  years: { year: number; photos: number; new_species: number }[]; // those with photos, newest first
  families: (Summary & { family: string | null })[]; // most species first; null, for species without one, last
  top_places: (Summary & { location: Place })[]; // the 5 with most photos
};

export type User = { id: number; email: string; species_name_language: NameLanguage; expires_at: string };

/** Fired on any 401 outside the login and password forms: the session expired or was ended elsewhere. */
export const SESSION_EXPIRED = "session-expired";
const HANDLE_OWN_401 = ["/auth/login", "/auth/password"];

export type Health = {
  status: string;
  postgis: string;
  exiftool: string | null;
  limits: { upload_mb: number; raw_upload_mb: number };
};

export const RAW_EXTENSIONS = ["dng", "cr2", "cr3", "nef", "nrw", "arw", "orf", "rw2", "raf", "pef"];
export const IMAGE_EXTENSIONS = ["jpg", "jpeg", "png", "tif", "tiff", "webp", "heic", "heif", ...RAW_EXTENSIONS];

/** After the last dot; a name without one is its own "extension", which matches nothing. */
const extension = (file: File) => file.name.slice(file.name.lastIndexOf(".") + 1).toLowerCase();

export const isRaw = (file: File) => RAW_EXTENSIONS.includes(extension(file));
export const isJpeg = (file: File) => ["jpg", "jpeg"].includes(extension(file));
/** The name without its extension, lower-cased: what the two files of a RAW+JPEG pair share ("DSC_0001"). */
export function stem(file: File): string {
  const dot = file.name.lastIndexOf(".");
  return (dot > 0 ? file.name.slice(0, dot) : file.name).toLowerCase();
}

/** Client-side check against the server's limits, so a hopeless upload fails before it starts. */
export function sizeProblem(file: File, limits: Health["limits"]): string | null {
  const raw = RAW_EXTENSIONS.includes(extension(file));
  const limitMb = raw ? limits.raw_upload_mb : limits.upload_mb;
  if (file.size > limitMb * 1024 * 1024) {
    return `${file.name}: ${raw ? "RAW" : "image"} files are limited to ${limitMb} MB`;
  }
  return null;
}

/** Where the photo was taken, if known. */
export const position = (photo: Photo): [number, number] | null =>
  photo.lat !== null && photo.lon !== null ? [photo.lat, photo.lon] : null;

export class ApiError extends Error {
  status: number;
  /** The whole error body, for the extra fields some answers carry (a 409's `species_id` or `photo_id`). */
  body: Record<string, unknown>;

  constructor(status: number, message: string, body: Record<string, unknown> = {}) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

/** Whether what was asked for doesn't exist (any more), or can't: anything else is a failure that may pass. */
export const isGone = (problem: unknown) =>
  problem instanceof ApiError && (problem.status === 404 || problem.status === 422);

/** What to tell the user about a failed request: the API's message, or `fallback` (a lost connection). */
export const errorText = (problem: unknown, fallback: string) =>
  problem instanceof ApiError ? problem.message : fallback;

/** FastAPI's `detail`: a string, or for validation errors (422) a list of `{msg}`. */
function errorMessage(detail: unknown): string | null {
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    const messages = detail.map((item: { msg?: unknown }) => item?.msg).filter((msg) => typeof msg === "string");
    if (messages.length > 0) return messages.join("; ");
  }
  return null;
}

async function request(path: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(`${BASE}api${path}`, init);
  if (!response.ok) {
    if (response.status === 401 && !HANDLE_OWN_401.includes(path)) {
      window.dispatchEvent(new Event(SESSION_EXPIRED));
    }
    const body: Record<string, unknown> = await response.json().catch(() => ({}));
    throw new ApiError(response.status, errorMessage(body.detail) ?? response.statusText, body);
  }
  return response;
}

/** A request whose response is JSON of type T. */
export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await request(path, init);
  const data: T = await response.json(); // the API's response models are the contract for T
  return data;
}

/**
 * Upload one photo with its species (plan 0008 §7), and the camera JPEG of a RAW+JPEG pair as `companion` (D12). A
 * `spot` is where the user says it was taken, instead of the camera's GPS (plan 0020 §4).
 * `fetch` can't report upload progress, so this uses XMLHttpRequest; `onProgress` gets the share sent, 0 to 1.
 * Errors are `ApiError`s as with `api()`, a 401 ends the session the same way, and a failed connection rejects
 * with a TypeError, as fetch does.
 */
export function uploadFile(
  file: File,
  companion: File | null,
  speciesIds: number[],
  spot: { lat: number; lon: number; name: string | null } | null,
  onProgress: (share: number) => void,
): Promise<Photo> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${BASE}api/photos`);
    xhr.upload.addEventListener("progress", (event) => {
      if (event.lengthComputable) onProgress(event.loaded / event.total);
    });
    xhr.addEventListener("load", () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(JSON.parse(xhr.responseText)); // the API's response model is the contract, as in api()
        return;
      }
      let body: Record<string, unknown> = {};
      try {
        body = JSON.parse(xhr.responseText);
      } catch {
        // not JSON: a proxy's error page; the status still says what happened
      }
      if (xhr.status === 401) window.dispatchEvent(new Event(SESSION_EXPIRED));
      reject(new ApiError(xhr.status, errorMessage(body.detail) ?? (xhr.statusText || "Upload failed"), body));
    });
    xhr.addEventListener("error", () => reject(new TypeError("Network error")));
    const form = new FormData();
    form.append("file", file);
    if (companion) form.append("companion", companion);
    for (const id of speciesIds) form.append("species_ids", String(id));
    if (spot) {
      form.append("lat", String(spot.lat));
      form.append("lon", String(spot.lon));
      if (spot.name !== null) form.append("place_name", spot.name);
    }
    xhr.send(form);
  });
}

/** "14 Nov 2026", in the browser's language. */
export const DATE_FORMAT: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" };

/** 52.3 MB, 840 KB. */
export const fileSize = (bytes: number) =>
  bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

/** A request without a response body (204). */
export async function send(path: string, init?: RequestInit): Promise<void> {
  await request(path, init);
}

export const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

/** Make the photo the picture of one of its species, or go back to the newest one when it already is (plan 0021). */
export const toggleFavourite = (photo: Photo, species: Species) =>
  api<Photo>(`/photos/${photo.id}/favourite/${species.id}`, {
    method: photo.favourite_of.includes(species.id) ? "DELETE" : "PUT",
  });

/**
 * Raise this whenever thumbnails are made differently (`THUMBNAIL_PX` in derivatives.py). Browsers keep each address's
 * picture for a year, through reloads and new logins, so only a new address shows them the new one. The API ignores it.
 */
const THUMBNAIL_VERSION = 3;

/** Smallest browser-viewable file; the API falls back to larger kinds and finally the original. */
export const fileUrl = (photoId: number, kind: PhotoFile["kind"] = "thumbnail") =>
  `${BASE}api/photos/${photoId}/file?kind=${kind}${kind === "thumbnail" ? `&v=${THUMBNAIL_VERSION}` : ""}`;

/** The date the photo was taken as the camera (or the user) recorded it, without time zone shifts. */
export const takenDate = (photo: Photo) =>
  photo.taken_at_local ? new Date(photo.taken_at_local).toLocaleDateString() : null;

/** The date and time the photo was taken, or only the day when that is all there is. */
export const takenText = (photo: Photo) =>
  photo.taken_at_local && photo.taken_time_known ? new Date(photo.taken_at_local).toLocaleString() : takenDate(photo);

const pad = (n: number) => String(n).padStart(2, "0");

/** 60 -> "UTC+01:00", -210 -> "UTC-03:30". */
export function offsetLabel(minutes: number): string {
  const sign = minutes < 0 ? "-" : "+";
  const abs = Math.abs(minutes);
  return `UTC${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}
