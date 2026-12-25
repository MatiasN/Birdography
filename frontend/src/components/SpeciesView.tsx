import { BirdIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { CARD_GRID } from "@/components/CoverCard";
import EmptyState from "@/components/EmptyState";
import ErrorAlert from "@/components/ErrorAlert";
import SpeciesCard from "@/components/SpeciesCard";
import { api, type SpeciesCount } from "@/api";

/** The Catalogue grouped by species (plan 0013): the species in the photos `query` matches, as a field guide. */
export default function SpeciesView({ query }: { query: string }) {
  const [result, setResult] = useState<{ query: string; species: SpeciesCount[] | null } | null>(null);

  useEffect(() => {
    let current = true;
    api<SpeciesCount[]>(`/photos/species${query}`).then(
      (species) => current && setResult({ query, species }),
      () => current && setResult({ query, species: null }),
    );
    return () => {
      current = false;
    };
  }, [query]);

  if (!result) return null;
  if (!result.species) return <ErrorAlert message="Could not load the species" />;
  if (result.species.length === 0) {
    return (
      <EmptyState icon={BirdIcon} title="No species here" heading="h2">
        None of these photos has a species yet. Pick one in a photo&apos;s details.
      </EmptyState>
    );
  }
  return (
    <div className={CARD_GRID}>
      {result.species.map((entry) => (
        <SpeciesCard key={entry.species.id} entry={entry} />
      ))}
    </div>
  );
}
