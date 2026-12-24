import CoverCard from "@/components/CoverCard";
import SpeciesNames from "@/components/SpeciesNames";
import { plural, type SpeciesCount } from "@/api";

/** A photographed species, leading to its page. */
export default function SpeciesCard({ entry }: { entry: SpeciesCount }) {
  return (
    <CoverCard to={`/species/${entry.species.id}`} photoId={entry.cover_photo_id}>
      <SpeciesNames species={entry.species} />
      <span className="block text-xs text-muted-foreground tabular-nums">{plural(entry.photos, "photo")}</span>
    </CoverCard>
  );
}
