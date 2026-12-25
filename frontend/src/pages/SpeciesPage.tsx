import { BirdIcon, ExternalLinkIcon, ImagesIcon, SearchXIcon } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import BackLink from "@/components/BackLink";
import EmptyState from "@/components/EmptyState";
import ErrorAlert from "@/components/ErrorAlert";
import Fact from "@/components/Fact";
import PhotoGrid from "@/components/PhotoGrid";
import PhotoPanel from "@/components/PhotoPanel";
import { Button } from "@/components/ui/button";
import { usePhotoList } from "@/hooks/usePhotoList";
import { useSpeciesNames } from "@/hooks/useSpeciesNames";
import { catalogueLink, daysLabel } from "@/lib/filters";
import { api, ApiError, plural, type RegionCount, type SpeciesCount, type SpeciesRecord } from "@/api";

/** What the page says about the species itself, and what the user's photos add up to. */
function About({ species, mine, regions }: { species: SpeciesRecord; mine?: SpeciesCount; regions: RegionCount[] }) {
  const { name } = useSpeciesNames();
  const photographed = mine && daysLabel(mine);
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{name(species)}</h1>
        {mine && <span className="text-sm text-muted-foreground">{plural(mine.photos, "photo")}</span>}
        {species.ebird_code && (
          <Button asChild variant="outline" size="sm" className="md:ml-auto">
            <a href={`https://ebird.org/species/${species.ebird_code}`} target="_blank" rel="noreferrer">
              <ExternalLinkIcon />
              eBird
            </a>
          </Button>
        )}
      </div>
      <dl className="flex flex-wrap gap-x-8 gap-y-3 text-sm">
        <Fact label="English">{species.name_en ?? "—"}</Fact>
        <Fact label="Portuguese">{species.name_pt ?? "—"}</Fact>
        <Fact label="Scientific">
          <i>{species.scientific_name}</i>
        </Fact>
        {species.family && (
          <Fact label="Family">
            {species.family}
            {species.order_name && <span className="text-muted-foreground"> · {species.order_name}</span>}
          </Fact>
        )}
        {photographed && <Fact label="Photographed">{photographed}</Fact>}
      </dl>
      {regions.length > 0 && (
        <ul aria-label="Where you photographed it" className="flex flex-wrap gap-2">
          {regions.map(({ region, photos }) => (
            <li key={region.code}>
              <Link
                to={catalogueLink({ species: [species.id], region: region.code })}
                className="inline-flex items-center gap-1.5 rounded-full border bg-background px-3 py-1 text-sm outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring"
              >
                {region.name}
                <span className="text-xs text-muted-foreground tabular-nums">{photos}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function SpeciesPhotos({ species }: { species: SpeciesRecord }) {
  const query = `?species_id=${species.id}`;
  const list = usePhotoList(query);
  const [mine, setMine] = useState<SpeciesCount>();
  const [regions, setRegions] = useState<RegionCount[]>([]);

  const load = useCallback(() => {
    // The answer also has the species photographed together with this one.
    void api<SpeciesCount[]>(`/photos/species${query}`).then(
      (counts) => setMine(counts.find((entry) => entry.species.id === species.id)),
      () => undefined,
    );
    void api<RegionCount[]>(`/photos/regions${query}`).then(setRegions, () => undefined);
  }, [query, species.id]);
  useEffect(load, [load]);

  const none = list.loaded && !list.error && list.photos.length === 0;

  return (
    <div className="flex flex-1">
      <div className="flex min-w-0 flex-1 flex-col gap-5 p-4 md:p-6 xl:p-8">
        <BackLink to="/species">Your species</BackLink>
        <About species={species} mine={mine} regions={regions} />
        <ErrorAlert message={list.error} />
        {none && (
          <EmptyState icon={ImagesIcon} title="Not photographed yet" heading="h2">
            Photos you tag with this species show up here.
          </EmptyState>
        )}
        <PhotoGrid list={list} />
      </div>
      <PhotoPanel list={list} onChange={load} />
    </div>
  );
}

/** One species: its names in the three languages, when and where the user photographed it, and the photos. */
export default function SpeciesPage() {
  const { id = "" } = useParams();
  const [found, setFound] = useState<{ id: string; species: SpeciesRecord | null; error: string | null } | null>(null);

  useEffect(() => {
    let current = true;
    // The id comes from the address; only a number can be one (the API answers 422 to anything else).
    api<SpeciesRecord>(`/species/${encodeURIComponent(id)}`).then(
      (species) => current && setFound({ id, species, error: null }),
      (problem) =>
        current &&
        setFound({ id, species: null, error: problem instanceof ApiError ? null : "Could not load the species" }),
    );
    return () => {
      current = false;
    };
  }, [id]);

  if (found?.id !== id) return null;
  if (found.species) return <SpeciesPhotos key={id} species={found.species} />;
  return (
    <div className="flex flex-1 flex-col gap-5 p-4 md:p-6 xl:p-8">
      <BackLink to="/species">Your species</BackLink>
      <ErrorAlert message={found.error} />
      {!found.error && (
        <EmptyState
          icon={SearchXIcon}
          title="No such species"
          action={
            <Button asChild variant="outline">
              <Link to="/species">
                <BirdIcon />
                Your species
              </Link>
            </Button>
          }
        >
          It may have been merged into another one, or deleted.
        </EmptyState>
      )}
    </div>
  );
}
