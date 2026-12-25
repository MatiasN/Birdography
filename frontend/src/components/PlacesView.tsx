import { MapPinOffIcon, SearchXIcon } from "lucide-react";
import { useEffect, useState } from "react";
import CoverCard, { CARD_GRID } from "@/components/CoverCard";
import EmptyState from "@/components/EmptyState";
import ErrorAlert from "@/components/ErrorAlert";
import SearchBox from "@/components/SearchBox";
import { api, placeName, plural, type PlaceCount } from "@/api";
import { dayLabel } from "@/lib/filters";
import { matchesText } from "@/lib/text";
import { cn } from "cn";

/** The name also finds a place by its region and country, which is all an unnamed one has. */
const matches = ({ location: { name, region } }: PlaceCount, search: string) =>
  matchesText(search, name ?? "", region?.name, region?.country);

type Section = { key: string; country: string; continent: string; region: string; places: PlaceCount[] };

/** The places by country and region, alphabetically; within a region in the order given, the latest visited first. */
function sections(places: PlaceCount[]): Section[] {
  const found = new Map<string, Section>();
  for (const place of places) {
    const { region } = place.location;
    const key = region?.code ?? "";
    const section = found.get(key) ?? {
      key,
      country: region?.country ?? "At sea",
      continent: region?.continent ?? "",
      region: region && region.code !== region.country_code ? region.name : "",
      places: [],
    };
    section.places.push(place);
    found.set(key, section);
  }
  return [...found.values()].toSorted(
    (a, b) =>
      Number(a.key === "") - Number(b.key === "") ||
      a.continent.localeCompare(b.continent) ||
      a.country.localeCompare(b.country) ||
      a.region.localeCompare(b.region),
  );
}

function Card({ entry }: { entry: PlaceCount }) {
  const { location, photos, species, cover_photo_id, last_day } = entry;
  return (
    <CoverCard to={`/catalogue/places/${location.id}`} photoId={cover_photo_id}>
      <span className={cn("block truncate font-medium", location.name === null && "text-muted-foreground italic")}>
        {placeName(location)}
      </span>
      <span className="block truncate text-xs text-muted-foreground tabular-nums">
        {plural(photos, "photo")} · {plural(species, "species", "species")}
      </span>
      {last_day && <span className="block truncate text-xs text-muted-foreground">{dayLabel(last_day)}</span>}
    </CoverCard>
  );
}

/** The Catalogue grouped by place (plan 0013): country, region, then the places, for the photos `query` matches. */
export default function PlacesView({ query }: { query: string }) {
  const [result, setResult] = useState<{ query: string; places: PlaceCount[] | null } | null>(null);
  const [search, setSearch] = useState("");

  useEffect(() => {
    let current = true;
    api<PlaceCount[]>(`/photos/locations${query}`).then(
      (places) => current && setResult({ query, places }),
      () => current && setResult({ query, places: null }),
    );
    return () => {
      current = false;
    };
  }, [query]);

  if (!result) return null;
  if (!result.places) return <ErrorAlert message="Could not load the places" />;
  if (result.places.length === 0) {
    return (
      <EmptyState icon={MapPinOffIcon} title="No places here" heading="h2">
        Photos are grouped by where they were taken, and none of these has a position. The camera&apos;s GPS gives one,
        or you pick the spot in a photo&apos;s details.
      </EmptyState>
    );
  }

  const shown = sections(result.places.filter((place) => matches(place, search)));
  return (
    <div className="space-y-6">
      <SearchBox label="Search places" placeholder="Place, region or country" value={search} onChange={setSearch} />
      {shown.length === 0 && (
        <EmptyState icon={SearchXIcon} title="No place matches" heading="h2">
          The search covers the names of places, regions and countries.
        </EmptyState>
      )}
      {shown.map((section, i) => (
        <section key={section.key} className="space-y-3">
          {section.country !== shown[i - 1]?.country && (
            <h2 className="border-b pb-2 text-lg font-semibold tracking-tight">
              {section.country}
              {section.continent && (
                <span className="ml-2 text-sm font-normal text-muted-foreground">{section.continent}</span>
              )}
            </h2>
          )}
          {section.region && <h3 className="text-sm font-medium text-muted-foreground">{section.region}</h3>}
          <div className={CARD_GRID}>
            {section.places.map((entry) => (
              <Card key={entry.location.id} entry={entry} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
