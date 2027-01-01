import { vi } from "vitest";
import type { Photo, PhotoFile, Place, Region, Species, User } from "@/api";
import type { Likely, Sighting } from "@/lib/near";

export type Answer = { status?: number; body?: unknown };
/** An answer, one that arrives later (see `deferred`), or a function that throws, as fetch does on network errors. */
type Reply = Answer | Promise<Answer> | (() => never);
/** Replies keyed by "METHOD /path?query" (the path after /api). */
export type Routes = Record<string, Reply>;

/** A promise the test resolves when it wants, to look at what happens in between. */
export function deferred<T = Answer>() {
  const handle: { resolve?: (value: T) => void } = {};
  const promise = new Promise<T>((done) => (handle.resolve = done));
  return { promise, resolve: (value: T) => handle.resolve?.(value) };
}

export type Call = { method: string; path: string; body: unknown };

/** Replace fetch with canned API replies; returns the calls made, in order. Unknown routes fail the test. */
export function mockApi(routes: Routes): Call[] {
  const calls: Call[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? "GET";
    const path = url.replace(/^\/api/, "");
    const body = typeof init.body === "string" ? JSON.parse(init.body) : init.body;
    calls.push({ method, path, body });
    const reply = routes[`${method} ${path}`];
    if (reply === undefined) throw new Error(`unexpected request: ${method} ${path}`);
    if (typeof reply === "function") return reply();
    const { status = 200, body: payload } = await reply;
    return new Response(status === 204 ? null : JSON.stringify(payload ?? {}), {
      status,
      statusText: status >= 400 ? "Failed" : "OK",
    });
  });
  return calls;
}

const file = (kind: PhotoFile["kind"]): PhotoFile => ({
  kind,
  url: `/photos/1/file?kind=${kind}`,
  format: "jpeg",
  is_raw: false,
  size_bytes: 1000,
  width: 8,
  height: 8,
});

export function makePhoto(overrides: Partial<Photo> = {}): Photo {
  return {
    id: 1,
    uploaded_at: "2026-05-01T10:00:00Z",
    taken_at: "2026-05-01T08:00:00Z",
    taken_at_local: "2026-05-01T09:00:00",
    taken_offset_minutes: 60,
    taken_at_manual: false,
    taken_time_known: true,
    camera: "Nikon Z 5",
    camera_make: "Nikon",
    camera_model: "Z 5",
    camera_manual: false,
    lens: "NIKKOR Z 100-400mm",
    iso: 800,
    shutter_seconds: 0.002,
    aperture: 5.6,
    focal_length_mm: 400,
    lat: 37.02,
    lon: -7.93,
    point_manual: false,
    region: null,
    species: [],
    favourite_of: [],
    keywords: [],
    location_id: null,
    location: null,
    files: [file("original"), file("thumbnail")],
    ...overrides,
  };
}

export const makeSpecies = (overrides: Partial<Species> = {}): Species => ({
  id: 1,
  scientific_name: "Ardea cinerea",
  name_en: "Grey Heron",
  name_pt: "Garça-real",
  ...overrides,
});

export const makeRegion = (overrides: Partial<Region> = {}): Region => ({
  code: "PT-11",
  name: "Lisboa",
  country_code: "PT",
  country: "Portugal",
  continent: "Europe",
  ...overrides,
});

export const makePlace = (overrides: Partial<Place> = {}): Place => ({
  id: 5,
  name: "Salreu",
  lat: 40.735,
  lon: -8.585,
  region: makeRegion({ code: "PT-01", name: "Aveiro" }),
  ...overrides,
});

/** A species reported nearby, as `GET /near` answers. */
export const makeSighting = (overrides: Partial<Sighting> = {}): Sighting => ({
  species: makeSpecies(),
  photos: 0,
  cover_photo_id: null,
  seen_on: "2026-12-20",
  count: 3,
  lat: 37.03,
  lon: -7.98,
  distance_km: 4.6,
  hotspot: "Ludo",
  hotspot_id: "L1024482",
  ...overrides,
});

/** A species usually found nearby, as `GET /near/likely` lists it. */
export const makeLikely = (overrides: Partial<Likely["species"][number]> = {}): Likely["species"][number] => ({
  species: makeSpecies(),
  likely: "very_likely",
  photos: 0,
  cover_photo_id: null,
  ...overrides,
});

/** /auth/me's shape; expires far enough out that Layout's timer never fires during a test. */
export const me = (overrides: Partial<User> = {}): User => ({
  id: 1,
  email: "me@example.com",
  species_name_language: "en",
  expires_at: new Date(Date.now() + 86400_000).toISOString(),
  ...overrides,
});

export const health = { status: "ok", postgis: "3.5", exiftool: "13.63", limits: { upload_mb: 40, raw_upload_mb: 70 } };
