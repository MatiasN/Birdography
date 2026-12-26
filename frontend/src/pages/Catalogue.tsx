import { ImagesIcon, SearchXIcon, UploadIcon } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import EmptyState from "@/components/EmptyState";
import FilterBar from "@/components/FilterBar";
import ErrorAlert from "@/components/ErrorAlert";
import PhotoGrid from "@/components/PhotoGrid";
import PhotoPanel from "@/components/PhotoPanel";
import PlacesView from "@/components/PlacesView";
import Segmented, { type SegmentedOption } from "@/components/Segmented";
import SpeciesView from "@/components/SpeciesView";
import { Button } from "@/components/ui/button";
import { usePhotoList } from "@/hooks/usePhotoList";
import { apiQuery, hasFilters, NO_FILTERS, readFilters, writeFilters, type Filters } from "@/lib/filters";
import { api, isGone, plural, type Camera, type RegionCount, type Species, type Summary } from "@/api";

type View = "photos" | "places" | "species";

/** What the Catalogue shows for the filters: the photos, or the places or species they are of (`?view=`). */
const VIEWS: SegmentedOption<View>[] = [
  { value: "photos", label: "Photos" },
  { value: "places", label: "Places" },
  { value: "species", label: "Species" },
];

export default function Catalogue() {
  const [params, setParams] = useSearchParams();
  const filters = readFilters(params);
  const filtering = hasFilters(filters);
  const query = apiQuery(filters); // "" without filters
  const list = usePhotoList(query);
  const view = VIEWS.find(({ value }) => value === params.get("view"))?.value ?? "photos";
  const { photos, loaded, error } = list;

  const [total, setTotal] = useState<Summary | null>(null);
  const [matching, setMatching] = useState<{ query: string; summary: Summary } | null>(null);
  const [cameras, setCameras] = useState<Camera[]>([]);
  const [regions, setRegions] = useState<RegionCount[]>([]);
  const [species, setSpecies] = useState<Record<number, Species>>({});

  /** A filter change is a new history entry, so Back undoes it; the open photo stays open. */
  const setFilters = useCallback((next: Filters) => setParams((now) => writeFilters(now, next)), [setParams]);

  /** Another view is a new history entry too, without the photo that was open. */
  const setView = (next: View) =>
    setParams((now) => {
      const changed = new URLSearchParams(now);
      changed.delete("photo");
      if (next === "photos") changed.delete("view");
      else changed.set("view", next);
      return changed;
    });

  useEffect(() => {
    void api<Summary>("/photos/summary").then(setTotal, () => undefined);
    void api<Camera[]>("/photos/cameras").then(setCameras, () => undefined);
    void api<RegionCount[]>("/photos/regions").then(setRegions, () => undefined);
  }, []);

  useEffect(() => {
    if (!query) return undefined;
    let current = true;
    api<Summary>(`/photos/summary${query}`).then(
      (summary) => current && setMatching({ query, summary }),
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, [query]);

  // Names for the species in the filter, when it came from a link or a reload; one that is gone leaves the filter.
  const missingKey = filters.species.filter((id) => !(id in species)).join(",");
  useEffect(() => {
    for (const id of missingKey.split(",").filter(Boolean).map(Number)) {
      api<Species>(`/species/${id}`).then(
        (found) => setSpecies((known) => ({ ...known, [id]: found })),
        (problem) => {
          if (!isGone(problem)) return; // it stays in the filter, without its name
          setParams(
            (now) => {
              const left = readFilters(now);
              return writeFilters(now, { ...left, species: left.species.filter((other) => other !== id) });
            },
            { replace: true },
          );
        },
      );
    }
  }, [missingKey, setParams]);

  const empty = loaded && !error && photos.length === 0;
  const count =
    matching?.query === query && total ? `${matching.summary.photos} of ${plural(total.photos, "photo")}` : undefined;

  return (
    <div className="flex flex-1">
      <div className="min-w-0 flex-1 space-y-5 p-4 md:p-6 xl:p-8">
        <div className="hidden items-center gap-3 md:flex">
          <h1 className="text-2xl font-semibold tracking-tight">Catalogue</h1>
          {total && (
            <span className="text-sm text-muted-foreground">
              {plural(total.photos, "photo")} · {plural(total.species, "species", "species")}
            </span>
          )}
          <Button asChild variant="outline" className="ml-auto">
            <Link to="/upload">
              <UploadIcon />
              Upload
            </Link>
          </Button>
        </div>

        {!(empty && !filtering) && (
          <FilterBar
            filters={filters}
            onChange={setFilters}
            cameras={cameras}
            regions={regions}
            species={species}
            onSpeciesPicked={(picked) => setSpecies((known) => ({ ...known, [picked.id]: picked }))}
            count={count}
          />
        )}
        {!(empty && !filtering) && (
          <div className="md:w-80">
            <Segmented options={VIEWS} value={view} onChange={setView} label="Group by" />
          </div>
        )}
        {count && <p className="text-sm text-muted-foreground md:hidden">{count}</p>}

        <ErrorAlert message={error} />

        {empty && !filtering && (
          <EmptyState
            icon={ImagesIcon}
            title="No photos yet."
            heading="h2"
            action={
              <Button asChild>
                <Link to="/upload">
                  <UploadIcon />
                  Upload photos
                </Link>
              </Button>
            }
          >
            Your photos show up here, newest first. Their date, camera and position are read from the files.
          </EmptyState>
        )}
        {empty && filtering && (
          <EmptyState
            icon={SearchXIcon}
            title="No photos match these filters"
            heading="h2"
            action={
              <Button variant="outline" onClick={() => setFilters(NO_FILTERS)}>
                Clear filters
              </Button>
            }
          >
            Try fewer filters, or a wider date range.
          </EmptyState>
        )}

        {view === "photos" && <PhotoGrid list={list} />}
        {!empty && view === "places" && <PlacesView query={query} />}
        {!empty && view === "species" && <SpeciesView query={query} />}
      </div>

      <PhotoPanel list={list} />
    </div>
  );
}
