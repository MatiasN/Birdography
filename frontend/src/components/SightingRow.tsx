import SpeciesRow from "@/components/SpeciesRow";
import { plural } from "@/api";
import { distanceLabel } from "@/lib/distance";
import { agoLabel, type Sighting } from "@/lib/near";

/** A species seen nearby lately, with when and where. */
export default function SightingRow({ sighting }: { sighting: Sighting }) {
  const { species, photos, cover_photo_id, seen_on, count, distance_km, hotspot, hotspot_id } = sighting;
  return (
    <SpeciesRow species={species} photos={photos} cover_photo_id={cover_photo_id}>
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
    </SpeciesRow>
  );
}
