import { MapPinnedIcon } from "lucide-react";
import { useEffect, useState } from "react";
import SearchBox from "@/components/SearchBox";
import { Button } from "@/components/ui/button";
import { api, placeName, plural, regionName, type PlaceCount, type Region } from "@/api";
import { dayLabel } from "@/lib/filters";
import { matchesText } from "@/lib/text";
import { cn } from "cn";

export type FoundPlace = {
  key: string;
  /** One of the user's own places, a town, a region, or a whole country. */
  kind: "place" | "town" | "region" | "country";
  label: string;
  detail: string;
  lat: number;
  lon: number;
};
type Props = {
  /** The user's places, as /photos/locations gives them. */
  places: PlaceCount[];
  onPick: (found: FoundPlace) => void;
  /** Whether the list of all of the user's places is open; without `onBrowse` there is no button for it. */
  browsing?: boolean;
  onBrowse?: (browsing: boolean) => void;
};
type RegionPosition = { region: Region; lat: number; lon: number };
type TownPosition = { name: string; region: Region | null; lat: number; lon: number };
type Answer = { text: string; regions: RegionPosition[]; towns: TownPosition[] };

/** After the last keystroke, so a word typed at once is one request. */
const PAUSE_MS = 250;
const MIN_LETTERS = 2;
const MAX_PLACES = 5;

/**
 * A search for somewhere to look around: the user's own named places, every region of the world by its name or its
 * country's, and towns. All come from the user's own server; no search service sees what is typed.
 */
export default function PlaceFinder({ places, onPick, browsing = false, onBrowse }: Props) {
  const [search, setSearch] = useState("");
  const [answer, setAnswer] = useState<Answer | null>(null);
  const text = search.trim();
  const searching = text.length >= MIN_LETTERS;

  useEffect(() => {
    if (!searching) return undefined;
    let current = true;
    const ask = setTimeout(() => {
      const q = encodeURIComponent(text);
      // One that fails leaves the results of the other.
      void Promise.all([
        api<RegionPosition[]>(`/near/regions?q=${q}`).catch(() => []),
        api<TownPosition[]>(`/near/towns?q=${q}`).catch(() => []),
      ]).then(([regions, towns]) => current && setAnswer({ text, regions, towns }));
    }, PAUSE_MS);
    return () => {
      current = false;
      clearTimeout(ask);
    };
  }, [text, searching]);

  const mine: FoundPlace[] = places
    .flatMap(({ location: { id, name, region, lat, lon } }) => {
      if (name === null || !matchesText(text, name)) return [];
      const detail = region ? `Your place · ${regionName(region)}` : "Your place";
      return [{ key: `place-${id}`, kind: "place" as const, label: name, detail, lat, lon }];
    })
    .slice(0, MAX_PLACES);
  const regions: FoundPlace[] = (answer?.regions ?? []).map(({ region, lat, lon }) => {
    const country = region.code === region.country_code;
    return {
      key: region.code,
      kind: country ? "country" : "region",
      label: region.name,
      detail: country ? region.continent : region.country,
      lat,
      lon,
    };
  });
  const towns: FoundPlace[] = (answer?.towns ?? []).map(({ name, region, lat, lon }) => ({
    key: `town-${lat},${lon}-${name}`,
    kind: "town",
    label: name,
    detail: region ? `Town · ${regionName(region)}` : "Town",
    lat,
    lon,
  }));
  /** Every place, unnamed ones too, in the order given: the latest visited first. */
  const all = (): FoundPlace[] =>
    places.map(({ location, photos, last_day }) => ({
      key: `place-${location.id}`,
      kind: "place",
      label: placeName(location),
      detail: [location.region && regionName(location.region), plural(photos, "photo"), last_day && dayLabel(last_day)]
        .filter(Boolean)
        .join(" · "),
      lat: location.lat,
      lon: location.lon,
    }));
  const found = searching ? [...mine, ...regions, ...towns] : browsing ? all() : [];

  return (
    <div className={cn("relative space-y-2", onBrowse ? "md:w-max" : "md:w-80")}>
      <div className="flex gap-2">
        <div className="min-w-0 flex-1">
          <SearchBox
            label="Search for a place"
            placeholder={onBrowse ? "Place or town" : "Your places, a town or a region"}
            value={search}
            onChange={setSearch}
          />
        </div>
        {onBrowse && places.length > 0 && (
          <Button
            variant="outline"
            aria-expanded={browsing && !searching}
            onClick={() => {
              setSearch("");
              onBrowse(searching || !browsing);
            }}
          >
            <MapPinnedIcon />
            Your places
          </Button>
        )}
      </div>
      {found.length > 0 && (
        <ul
          aria-label={searching ? "Places found" : "Your places"}
          className="absolute inset-x-0 top-full z-20 mt-1 max-h-72 overflow-y-auto rounded-lg border bg-popover p-1 text-popover-foreground shadow-md"
        >
          {found.map((place) => (
            <li key={place.key}>
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  onPick(place);
                }}
                className="w-full rounded-md px-2 py-1.5 text-left text-sm outline-none hover:bg-accent focus-visible:bg-accent"
              >
                <span className="block truncate font-medium">{place.label}</span>
                <span className="block truncate text-xs text-muted-foreground">{place.detail}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {searching && found.length === 0 && answer?.text === text && (
        <p className="text-sm text-muted-foreground">
          No place, town or region with this name. For a hide or a lagoon, click or tap it on the map instead.
        </p>
      )}
    </div>
  );
}
