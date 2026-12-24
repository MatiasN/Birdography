import { GitMergeIcon, ImagesIcon, MapPinOffIcon, PencilIcon } from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import BackLink from "@/components/BackLink";
import EmptyState from "@/components/EmptyState";
import ErrorAlert from "@/components/ErrorAlert";
import Fact from "@/components/Fact";
import PhotoGrid from "@/components/PhotoGrid";
import PhotoPanel from "@/components/PhotoPanel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { usePhotoList } from "@/hooks/usePhotoList";
import { useSave } from "@/hooks/useSave";
import { useSpeciesNames } from "@/hooks/useSpeciesNames";
import {
  api,
  ApiError,
  json,
  placeName,
  plural,
  regionName,
  type Place,
  type PlaceCount,
  type SpeciesCount,
} from "@/api";
import { distanceKm, distanceLabel } from "@/lib/distance";
import { daysLabel } from "@/lib/filters";

// Loaded with the first place opened: it brings Leaflet.
const PlaceMap = lazy(() => import("@/components/PlaceMap"));

const PLACES = "/catalogue?view=places";
/** How many other places the merge menu offers, the nearest first: two that are one are never far apart. */
const NEAREST = 8;

/** Outside the component, so it runs once, when the field appears. */
const focus = (input: HTMLInputElement | null) => input?.focus();

/** The place's name, and a form in its stead while it is being changed. */
function Name({ place, onChange }: { place: Place; onChange: (place: Place) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const { saving, error, run } = useSave();

  if (draft === null) {
    return (
      <div className="flex items-center gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">{placeName(place)}</h1>
        <Button
          variant={place.name === null ? "outline" : "ghost"}
          size="sm"
          onClick={() => setDraft(place.name ?? "")}
        >
          <PencilIcon />
          {place.name === null ? "Name it" : "Rename"}
        </Button>
      </div>
    );
  }
  return (
    <form
      className="space-y-2"
      onSubmit={(event) => {
        event.preventDefault();
        void run(async () => {
          onChange(await api<Place>(`/locations/${place.id}`, json("PATCH", { name: draft })));
          setDraft(null);
        }, "Could not save the name");
      }}
    >
      <div className="flex max-w-lg gap-2">
        <Input
          aria-label="Name of the place"
          ref={focus}
          maxLength={200}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
        <Button type="submit" disabled={saving || draft.trim() === ""}>
          Save
        </Button>
        <Button type="button" variant="outline" disabled={saving} onClick={() => setDraft(null)}>
          Cancel
        </Button>
      </div>
      <ErrorAlert message={error} />
    </form>
  );
}

/** Two places that are really one: move these photos to another place, picked from the nearest. */
function Merge({ place, others }: { place: Place; others: PlaceCount[] }) {
  const navigate = useNavigate();
  const { saving, error, run } = useSave();
  const [target, setTarget] = useState<Place | null>(null);
  const nearest = others
    .map(({ location, photos }) => ({ location, photos, km: distanceKm(place, location) }))
    .toSorted((a, b) => a.km - b.km)
    .slice(0, NEAREST);

  const merge = (into: Place) =>
    void run(async () => {
      await api<Place>(`/locations/${place.id}/merge-into/${into.id}`, { method: "POST" });
      await navigate(`/catalogue/places/${into.id}`, { replace: true });
    }, "Could not merge the places");

  return (
    <Popover onOpenChange={() => setTarget(null)}>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm">
          <GitMergeIcon />
          Merge
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 space-y-2 p-2">
        <p className="px-2 pt-1 text-sm text-muted-foreground">
          Same place as another one? Its photos move there and “{placeName(place)}” goes away. This can&apos;t be
          undone.
        </p>
        <ul className="max-h-72 overflow-y-auto">
          {nearest.map(({ location, photos, km }) => (
            <li key={location.id}>
              <button
                type="button"
                aria-pressed={target?.id === location.id}
                disabled={saving}
                onClick={() => setTarget(location)}
                className="flex w-full items-center justify-between gap-4 rounded-md px-2 py-1.5 text-left text-sm outline-none hover:bg-accent focus-visible:bg-accent aria-pressed:bg-accent"
              >
                <span className="min-w-0">
                  <span className="block truncate">{placeName(location)}</span>
                  <span className="block truncate text-xs text-muted-foreground">{plural(photos, "photo")}</span>
                </span>
                <span className="text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                  {distanceLabel(km)}
                </span>
              </button>
            </li>
          ))}
        </ul>
        {target && (
          <Button size="sm" className="w-full" disabled={saving} onClick={() => merge(target)}>
            <span className="truncate">Merge into “{placeName(target)}”</span>
          </Button>
        )}
        <ErrorAlert message={error} />
      </PopoverContent>
    </Popover>
  );
}

/** Every species photographed at the place, with the number of photos, each leading to its page. */
function SpeciesHere({ species }: { species: SpeciesCount[] }) {
  const { name } = useSpeciesNames();
  return (
    <section className="space-y-2">
      <h2 className="font-medium">{plural(species.length, "species", "species")} here</h2>
      <ul aria-label="Species here" className="flex flex-wrap gap-2">
        {species.map((entry) => (
          <li key={entry.species.id}>
            <Link
              to={`/species/${entry.species.id}`}
              className="inline-flex items-center gap-1.5 rounded-full border bg-background px-3 py-1 text-sm outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring"
            >
              {name(entry.species)}
              <span className="text-xs text-muted-foreground tabular-nums">{entry.photos}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function PlaceDetails({ place, onChange }: { place: Place; onChange: (place: Place) => void }) {
  const query = `?location_id=${place.id}`;
  const list = usePhotoList(query);
  const [species, setSpecies] = useState<SpeciesCount[]>([]);
  const [places, setPlaces] = useState<PlaceCount[]>([]);

  const load = useCallback(() => {
    void api<SpeciesCount[]>(`/photos/species${query}`).then(setSpecies, () => undefined);
    void api<PlaceCount[]>("/photos/locations").then(setPlaces, () => undefined);
  }, [query]);
  useEffect(load, [load]);

  const mine = places.find((entry) => entry.location.id === place.id);
  const others = places.filter((entry) => entry !== mine);
  const visited = mine && daysLabel(mine);
  const none = list.loaded && !list.error && list.photos.length === 0;

  return (
    <div className="flex flex-1">
      <div className="flex min-w-0 flex-1 flex-col gap-5 p-4 md:p-6 xl:p-8">
        <BackLink to={PLACES}>Your places</BackLink>
        <div className="flex flex-wrap items-start gap-2">
          <Name place={place} onChange={onChange} />
          {others.length > 0 && <Merge place={place} others={others} />}
        </div>
        <dl className="flex flex-wrap gap-x-8 gap-y-3 text-sm">
          {place.region && <Fact label="Region">{regionName(place.region)}</Fact>}
          {mine && <Fact label="Photos">{mine.photos}</Fact>}
          {visited && <Fact label="Visited">{visited}</Fact>}
        </dl>
        <Suspense fallback={<div className="h-56 rounded-xl border bg-muted" />}>
          <PlaceMap place={place} />
        </Suspense>
        {species.length > 0 && <SpeciesHere species={species} />}
        <ErrorAlert message={list.error} />
        {none && (
          <EmptyState icon={ImagesIcon} title="No photos here" heading="h2">
            Photos taken within a kilometre of this place join it.
          </EmptyState>
        )}
        <PhotoGrid list={list} />
      </div>
      <PhotoPanel list={list} onChange={load} />
    </div>
  );
}

/** A place: its name, where it is, every species photographed there and the photos (plan 0013). */
export default function PlacePage() {
  const { id = "" } = useParams();
  const [found, setFound] = useState<{ id: string; place: Place | null; error: string | null } | null>(null);

  useEffect(() => {
    let current = true;
    api<Place>(`/locations/${encodeURIComponent(id)}`).then(
      (place) => current && setFound({ id, place, error: null }),
      (problem) =>
        current &&
        setFound({ id, place: null, error: problem instanceof ApiError ? null : "Could not load the place" }),
    );
    return () => {
      current = false;
    };
  }, [id]);

  if (found?.id !== id) return null;
  if (found.place) {
    return <PlaceDetails key={id} place={found.place} onChange={(place) => setFound({ id, place, error: null })} />;
  }
  return (
    <div className="flex flex-1 flex-col gap-5 p-4 md:p-6 xl:p-8">
      <BackLink to={PLACES}>Your places</BackLink>
      <ErrorAlert message={found.error} />
      {!found.error && (
        <EmptyState icon={MapPinOffIcon} title="No such place">
          It may have been merged into another one. A place without a name also goes when its last photo leaves it.
        </EmptyState>
      )}
    </div>
  );
}
