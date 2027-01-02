import "leaflet/dist/leaflet.css";
import { useEffect, useMemo, useState } from "react";
import { CircleMarker, MapContainer, TileLayer, Tooltip, useMap } from "react-leaflet";
import ClickToPick from "@/components/ClickToPick";
import ErrorAlert from "@/components/ErrorAlert";
import FullScreenSheet from "@/components/FullScreenSheet";
import InvalidateOnResize from "@/components/InvalidateOnResize";
import Pin from "@/components/Pin";
import PlaceFinder, { type FoundPlace } from "@/components/PlaceFinder";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { placeName, plural, type Place, type PlaceCount } from "@/api";
import { useAnswer } from "@/hooks/useAnswer";
import { useSave } from "@/hooks/useSave";
import { distanceKm } from "@/lib/distance";
import { ATTRIBUTION, DEFAULT_CENTER, DEFAULT_ZOOM, OSM } from "@/map";

export type Spot = { lat: number; lon: number };
type View = Spot & { zoom: number };

type Props = {
  title: string;
  /** Where the pin starts; null for nowhere yet. */
  start: Spot | null;
  /**
   * Places already chosen for photos the server doesn't have yet: new ones, with a negative id, and those there that
   * will get a name. Read once, on opening.
   */
  chosen?: Place[];
  /**
   * Takes the spot, with the name typed for its place or null and the place it is in or null, and closes the picker
   * once that worked. A failure is shown here, to try again.
   */
  onUse: (spot: Spot, name: string | null, place: Place | null) => Promise<void>;
  onClose: () => void;
};

const NO_PLACES: PlaceCount[] = [];
const NO_CHOSEN: Place[] = [];
/** emerald-700: fixed, because the tiles stay light in the dark theme. */
const PLACE = "#047857";
/** How far around it a place reaches, as on the server (`places.RADIUS_M`): a photo taken there belongs to it. */
const REACH_KM = 1;
/** How close the map goes to what was found. */
const ZOOM: Record<FoundPlace["kind"], number> = { place: 14, town: 13, region: 9, country: 6 };

/** The places as they will be once the photos of `chosen` are sent. */
function withChosen(saved: Place[], chosen: Place[]): Place[] {
  const named = new Map(chosen.filter((place) => place.name !== null).map((place) => [place.id, place.name]));
  const now = saved.map((place) => ({ ...place, name: place.name ?? named.get(place.id) ?? null }));
  return [...now, ...unsaved(chosen, saved).map((place) => ({ ...place, name: named.get(place.id) ?? null }))];
}

/** The new places among `chosen`, each once, without those that a photo sent meanwhile has already started. */
function unsaved(chosen: Place[], saved: Place[]): Place[] {
  const fresh = new Map(chosen.filter((place) => place.id < 0).map((place) => [place.id, place]));
  return [...fresh.values()].filter((place) => !placeAt(place, saved));
}

/** Moves the map around it whenever it is given another view. */
function MoveTo({ view }: { view: View | null }) {
  const map = useMap();
  useEffect(() => {
    if (view) map.setView([view.lat, view.lon], view.zoom);
  }, [map, view]);
  return null;
}

/** The place a photo taken at `spot` would belong to: the nearest that reaches it, or null for a new one. */
function placeAt(spot: Spot, places: Place[]): Place | null {
  const [nearest] = places
    .map((place) => ({ place, km: distanceKm(spot, place) }))
    .filter(({ km }) => km <= REACH_KM)
    .toSorted((a, b) => a.km - b.km);
  return nearest?.place ?? null;
}

/**
 * A map over the whole screen to say where something is (plan 0020): tap it, drag the pin, or take one of the places
 * there already. A place without a name can be given one (plan 0022). It knows nothing of what the spot is for.
 */
export default function SpotPicker({ title, start, chosen = NO_CHOSEN, onUse, onClose }: Props) {
  const [pending] = useState(chosen);
  const places = useAnswer<PlaceCount[]>("/photos/locations")?.data ?? NO_PLACES;
  /** Every place, those without photos too: what tells whether the pin is somewhere new. Null until it is known. */
  const saved = useAnswer<Place[]>("/locations")?.data ?? null;
  const known = useMemo(() => saved && withChosen(saved, pending), [saved, pending]);
  /** Where the user put the pin. */
  const [picked, setPicked] = useState<Spot | null>(null);
  const [name, setName] = useState("");
  const [found, setFound] = useState<View | null>(null);
  const [browsing, setBrowsing] = useState(false);
  const { saving, error, run } = useSave();
  const pin = picked ?? start;
  const here = picked && known && placeAt(picked, known);
  const photosHere = here && places.find(({ location }) => location.id === here.id)?.photos;
  const nameless = picked !== null && known !== null && !here?.name;

  // With no spot yet, the map opens at the place chosen last, else where the user was last: the first in the list.
  const last = useMemo(() => {
    const latest = pending.at(-1) ?? places[0]?.location;
    return latest ? { lat: latest.lat, lon: latest.lon, zoom: 11 } : null;
  }, [places, pending]);
  const markers = [...places.map(({ location }) => location), ...(known ?? []).filter((place) => place.id < 0)];

  function put(spot: Spot) {
    setPicked(spot);
    setBrowsing(false);
  }

  function take({ kind, lat, lon }: FoundPlace) {
    setFound({ lat, lon, zoom: ZOOM[kind] });
    if (kind === "place") put({ lat, lon });
    else setBrowsing(false);
  }

  const hint = pin ? "Tap the map or drag the pin to move it." : "Tap the map where it was.";
  return (
    <FullScreenSheet title={title} onClose={onClose}>
      <div className="flex h-full flex-col">
        <div className="border-b p-2">
          <PlaceFinder places={places} onPick={take} browsing={browsing} onBrowse={setBrowsing} />
        </div>
        {/* isolate: Leaflet's controls (z-index 1000) stay under the list of places. */}
        <div className="isolate min-h-0 flex-1">
          <MapContainer
            center={start ? [start.lat, start.lon] : DEFAULT_CENTER}
            zoom={start ? 14 : DEFAULT_ZOOM}
            className="size-full"
          >
            <TileLayer url={OSM} attribution={ATTRIBUTION} />
            <InvalidateOnResize />
            <MoveTo view={found ?? (pin ? null : last)} />
            <ClickToPick onPick={put} />
            {markers.map((location) => (
              <CircleMarker
                key={location.id}
                center={[location.lat, location.lon]}
                radius={9}
                pathOptions={{ color: PLACE }}
                bubblingMouseEvents={false}
                eventHandlers={{ click: () => put({ lat: location.lat, lon: location.lon }) }}
              >
                <Tooltip>{placeName(location)}</Tooltip>
              </CircleMarker>
            ))}
            {pin && <Pin position={pin} title="Drag to move it" onMove={put} />}
          </MapContainer>
        </div>
        <form
          className="space-y-2 border-t p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
          onSubmit={
            picked
              ? (event) => {
                  event.preventDefault();
                  void run(() => onUse(picked, (nameless && name.trim()) || null, here), "Could not save the position");
                }
              : undefined
          }
        >
          <ErrorAlert message={error} />
          {nameless && (
            <Input
              aria-label="Name of the place"
              placeholder="Name this place (optional)"
              autoComplete="off"
              enterKeyHint="done"
              maxLength={200}
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="md:max-w-md"
            />
          )}
          <div className="flex items-center gap-2">
            <p className="min-w-0 flex-1 text-sm" aria-live="polite">
              {picked ? (
                <>
                  {known && <span className="block truncate font-medium">{here ? placeName(here) : "New place"}</span>}
                  <span className="block truncate text-muted-foreground">
                    {photosHere ? plural(photosHere, "photo") : `${picked.lat.toFixed(4)}, ${picked.lon.toFixed(4)}`}
                  </span>
                </>
              ) : (
                <span className="text-muted-foreground">{hint}</span>
              )}
            </p>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!picked || saving}>
              Use this spot
            </Button>
          </div>
        </form>
      </div>
    </FullScreenSheet>
  );
}
