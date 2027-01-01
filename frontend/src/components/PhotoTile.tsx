import { MapPinOffIcon, StarIcon } from "lucide-react";
import { cn } from "cn";
import { fileUrl, takenDate, type Photo } from "@/api";
import { useSpeciesNames } from "@/hooks/useSpeciesNames";

type Props = {
  photo: Photo;
  selected: boolean;
  /** Marked as the favourite of the species whose photos these are. */
  favourite: boolean;
  onOpen: () => void;
};

/** A photo in a grid: its picture, first species, date and camera, and a hint when it has no position. */
export default function PhotoTile({ photo, selected, favourite, onOpen }: Props) {
  const { name } = useSpeciesNames();
  const [first] = photo.species;
  const more = photo.species.length - 1;
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-pressed={selected}
      className={cn(
        "overflow-hidden rounded-xl border bg-card text-left text-card-foreground shadow-xs outline-none transition-shadow hover:shadow-md focus-visible:ring-3 focus-visible:ring-ring",
        selected && "ring-2 ring-primary ring-offset-2 ring-offset-background",
      )}
    >
      <span className="relative block">
        <img src={fileUrl(photo.id)} alt="" loading="lazy" className="aspect-square w-full bg-muted object-cover" />
        {photo.lat === null && (
          <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-md bg-background/90 px-1.5 py-0.5 text-xs font-medium text-warning shadow-xs">
            <MapPinOffIcon className="size-3" aria-hidden="true" />
            No position
          </span>
        )}
        {favourite && (
          <span className="absolute top-2 right-2 rounded-md bg-background/90 p-1 text-primary shadow-xs">
            <StarIcon className="size-3.5 fill-current" aria-hidden="true" />
            <span className="sr-only">Favourite</span>
          </span>
        )}
      </span>
      <span className="block px-3 py-2">
        <span className="block truncate text-sm font-medium">
          {first ? (
            <>
              {name(first)}
              {more > 0 && <span className="text-muted-foreground"> +{more}</span>}
            </>
          ) : (
            <span className="text-muted-foreground italic">No species yet</span>
          )}
        </span>
        <span className="block truncate text-xs text-muted-foreground">
          {takenDate(photo) ?? "No date"} · {photo.camera ?? "Unknown camera"}
        </span>
      </span>
    </button>
  );
}
