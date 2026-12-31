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
import { placeName, type PlaceCount } from "@/api";
import { useAnswer } from "@/hooks/useAnswer";
import { useSave } from "@/hooks/useSave";
import { ATTRIBUTION, DEFAULT_CENTER, DEFAULT_ZOOM, OSM } from "@/map";

export type Spot = { lat: number; lon: number };
type View = Spot & { zoom: number };

type Props = {
  title: string;
  /** Where the pin starts; null for nowhere yet. */
  start: Spot | null;
  /** Takes the spot, and closes the picker once that worked. A failure is shown here, to try again. */
  onUse: (spot: Spot) => Promise<void>;
  onClose: () => void;
};

const NO_PLACES: PlaceCount[] = [];
/** emerald-700: fixed, because the tiles stay light in the dark theme. */
const PLACE = "#047857";
/** How close the map goes to what was found. */
const ZOOM: Record<FoundPlace["kind"], number> = { place: 14, region: 9, country: 6 };

/** Moves the map around it whenever it is given another view. */
function MoveTo({ view }: { view: View | null }) {
  const map = useMap();
  useEffect(() => {
    if (view) map.setView([view.lat, view.lon], view.zoom);
  }, [map, view]);
  return null;
}

/**
 * A map over the whole screen to say where something is (plan 0020): tap it, drag the pin, or take one of the places
 * there already. It knows nothing of what the spot is for.
 */
export default function SpotPicker({ title, start, onUse, onClose }: Props) {
  const places = useAnswer<PlaceCount[]>("/photos/locations")?.data ?? NO_PLACES;
  /** Where the user put the pin, and the name of the place when it is on one. */
  const [picked, setPicked] = useState<{ spot: Spot; name: string | null } | null>(null);
  const [found, setFound] = useState<View | null>(null);
  const [browsing, setBrowsing] = useState(false);
  const { saving, error, run } = useSave();
  const pin = picked?.spot ?? start;

  // With no spot yet, the map opens where the user was last: the first place in the list.
  const last = useMemo(() => {
    const [latest] = places;
    return latest ? { lat: latest.location.lat, lon: latest.location.lon, zoom: 11 } : null;
  }, [places]);

  function put(spot: Spot, name: string | null = null) {
    setPicked({ spot, name });
    setBrowsing(false);
  }

  function take({ kind, label, lat, lon }: FoundPlace) {
    setFound({ lat, lon, zoom: ZOOM[kind] });
    if (kind === "place") put({ lat, lon }, label);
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
            {places.map(({ location }) => (
              <CircleMarker
                key={location.id}
                center={[location.lat, location.lon]}
                radius={9}
                pathOptions={{ color: PLACE }}
                bubblingMouseEvents={false}
                eventHandlers={{ click: () => put({ lat: location.lat, lon: location.lon }, placeName(location)) }}
              >
                <Tooltip>{placeName(location)}</Tooltip>
              </CircleMarker>
            ))}
            {pin && <Pin position={pin} title="Drag to move it" onMove={put} />}
          </MapContainer>
        </div>
        <div className="space-y-2 border-t p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <ErrorAlert message={error} />
          <div className="flex items-center gap-2">
            <p className="line-clamp-2 min-w-0 flex-1 text-sm" aria-live="polite">
              {picked ? (
                (picked.name ?? `${picked.spot.lat.toFixed(4)}, ${picked.spot.lon.toFixed(4)}`)
              ) : (
                <span className="text-muted-foreground">{hint}</span>
              )}
            </p>
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button
              disabled={!picked || saving}
              onClick={picked ? () => void run(() => onUse(picked.spot), "Could not save the position") : undefined}
            >
              Use this spot
            </Button>
          </div>
        </div>
      </div>
    </FullScreenSheet>
  );
}
