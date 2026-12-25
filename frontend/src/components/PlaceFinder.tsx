import { useEffect, useState } from "react";
import SearchBox from "@/components/SearchBox";
import { api, regionName, type PlaceCount, type Region } from "@/api";
import { matchesText } from "@/lib/text";

type Found = { key: string; label: string; detail: string; lat: number; lon: number };
type RegionPosition = { region: Region; lat: number; lon: number };

/** After the last keystroke, so a word typed at once is one request. */
const PAUSE_MS = 250;
const MIN_LETTERS = 2;
const MAX_PLACES = 5;

/**
 * A search for somewhere to look around: the user's own named places, and every region of the world by its name or its
 * country's. Both come from the user's own server; no search service sees what is typed.
 */
export default function PlaceFinder({ onPick }: { onPick: (position: { lat: number; lon: number }) => void }) {
  const [search, setSearch] = useState("");
  const [places, setPlaces] = useState<PlaceCount[]>([]);
  const [answer, setAnswer] = useState<{ text: string; regions: RegionPosition[] } | null>(null);
  const text = search.trim();
  const searching = text.length >= MIN_LETTERS;

  useEffect(() => {
    void api<PlaceCount[]>("/photos/locations").then(setPlaces, () => undefined);
  }, []);

  useEffect(() => {
    if (!searching) return undefined;
    let current = true;
    const ask = setTimeout(() => {
      api<RegionPosition[]>(`/near/regions?q=${encodeURIComponent(text)}`).then(
        (regions) => current && setAnswer({ text, regions }),
        () => current && setAnswer({ text, regions: [] }),
      );
    }, PAUSE_MS);
    return () => {
      current = false;
      clearTimeout(ask);
    };
  }, [text, searching]);

  const mine: Found[] = places
    .flatMap(({ location: { id, name, region, lat, lon } }) => {
      if (name === null || !matchesText(text, name)) return [];
      const detail = region ? `Your place · ${regionName(region)}` : "Your place";
      return [{ key: `place-${id}`, label: name, detail, lat, lon }];
    })
    .slice(0, MAX_PLACES);
  const regions: Found[] = (answer?.regions ?? []).map(({ region, lat, lon }) => ({
    key: region.code,
    label: region.name,
    detail: region.code === region.country_code ? region.continent : region.country,
    lat,
    lon,
  }));
  const found = [...mine, ...regions];

  return (
    <div className="relative space-y-2 md:w-80">
      <SearchBox
        label="Search for a place"
        placeholder="Your places, a region or a country"
        value={search}
        onChange={setSearch}
      />
      {searching && found.length > 0 && (
        <ul
          aria-label="Places found"
          className="absolute inset-x-0 top-full z-20 mt-1 max-h-72 overflow-y-auto rounded-lg border bg-popover p-1 text-popover-foreground shadow-md"
        >
          {found.map(({ key, label, detail, lat, lon }) => (
            <li key={key}>
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  onPick({ lat, lon });
                }}
                className="w-full rounded-md px-2 py-1.5 text-left text-sm outline-none hover:bg-accent focus-visible:bg-accent"
              >
                <span className="block truncate font-medium">{label}</span>
                <span className="block truncate text-xs text-muted-foreground">{detail}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {searching && found.length === 0 && answer?.text === text && (
        <p className="text-sm text-muted-foreground">
          No place or region with this name. For a town, click or tap it on the map instead.
        </p>
      )}
    </div>
  );
}
