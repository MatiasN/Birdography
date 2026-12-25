import { BirdIcon, CameraIcon } from "lucide-react";
import { Link } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { fileUrl, plural, speciesName, speciesOtherNames } from "@/api";
import { useSpeciesNames } from "@/hooks/useSpeciesNames";
import { distanceLabel } from "@/lib/distance";
import { agoLabel, type Sighting } from "@/lib/near";
import { cn } from "cn";

/** A species seen nearby: the user's newest photo of it, when and where it was seen, and whether it is photographed. */
export default function SightingRow({ sighting }: { sighting: Sighting }) {
  const { language } = useSpeciesNames();
  const { species, photos, cover_photo_id, seen_on, count, distance_km, hotspot, hotspot_id } = sighting;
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
        <p className="mt-0.5 truncate text-xs text-muted-foreground">
          {/* The position is only known to about a kilometre, so nothing closer is claimed. */}
          {agoLabel(seen_on)} · {distance_km < 1 ? "under 1 km" : distanceLabel(distance_km)}
          {count !== null && ` · ${plural(count, "bird")}`}
          {hotspot !== null && (
            <>
              {" · "}
              <a
                href={`https://ebird.org/hotspot/${hotspot_id}`}
                target="_blank"
                rel="noreferrer"
                className="rounded-sm underline underline-offset-2 outline-none focus-visible:ring-3 focus-visible:ring-ring"
              >
                {hotspot}
              </a>
            </>
          )}
        </p>
      </div>
    </li>
  );
}
