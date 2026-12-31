import { useMemo } from "react";
import type { Place, PlaceCount } from "@/api";
import { useAnswer } from "@/hooks/useAnswer";

/** One of the user's places; `visits` is null for a place with a name that no photo is in any more. */
export type MyPlace = { place: Place; visits: PlaceCount | null };

/**
 * Every place of the user (plan 0022): those without a name first, the latest visited on top, then the others by name.
 * Null until they are known, "failed" when they can't be loaded.
 */
export function useMyPlaces(): MyPlace[] | "failed" | null {
  const every = useAnswer<Place[]>("/locations"); // by name
  const visited = useAnswer<PlaceCount[]>("/photos/locations"); // the latest visited first
  return useMemo(() => {
    if (!every || !visited) return null;
    if (!every.data || !visited.data) return "failed";
    const counts = visited.data;
    const unnamed = counts
      .filter(({ location }) => location.name === null)
      .map((visits) => ({ place: visits.location, visits }));
    const named = every.data
      .filter((place) => place.name !== null)
      .map((place) => ({ place, visits: counts.find(({ location }) => location.id === place.id) ?? null }));
    return [...unnamed, ...named];
  }, [every, visited]);
}
