import { BirdIcon, CameraIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { fileUrl, plural, speciesName, speciesOtherNames, type Species } from "@/api";
import { useSpeciesNames } from "@/hooks/useSpeciesNames";
import { cn } from "cn";

type Props = {
  /** `id` is null for a species that isn't in the list, which has no page. */
  species: Omit<Species, "id"> & { id: number | null };
  photos: number;
  cover_photo_id: number | null;
  /** A last line about it. */
  children?: ReactNode;
};

/** A species reported somewhere: the user's newest photo of it, its names, and whether it is photographed. */
export default function SpeciesRow({ species, photos, cover_photo_id, children }: Props) {
  const { language } = useSpeciesNames();
  const named = { ...species, id: species.id ?? 0 };
  const name = speciesName(named, language);
  return (
    <li className="flex items-center gap-3 rounded-xl border bg-card p-2 pr-3 text-card-foreground shadow-xs">
      {cover_photo_id === null ? (
        <span className="grid size-16 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
          <BirdIcon className="size-6" aria-hidden="true" />
        </span>
      ) : (
        <img src={fileUrl(cover_photo_id)} alt="" loading="lazy" className="size-16 shrink-0 rounded-lg object-cover" />
      )}
      <div className="min-w-0 flex-1 text-sm">
        <div className="flex items-start justify-between gap-2">
          {species.id === null ? (
            <span className="truncate font-medium">{name}</span>
          ) : (
            <Link
              to={`/species/${species.id}`}
              className="truncate rounded-sm font-medium outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring"
            >
              {name}
            </Link>
          )}
          <Badge
            variant="outline"
            className={cn("shrink-0", photos > 0 ? "border-primary/40 text-primary" : "text-warning")}
          >
            {photos > 0 ? (
              <>
                <CameraIcon aria-hidden="true" />
                {plural(photos, "photo")}
              </>
            ) : (
              "Not yet"
            )}
          </Badge>
        </div>
        <p className="truncate text-xs text-muted-foreground">{speciesOtherNames(named, language)}</p>
        {children && <p className="mt-0.5 truncate text-xs text-muted-foreground">{children}</p>}
      </div>
    </li>
  );
}
