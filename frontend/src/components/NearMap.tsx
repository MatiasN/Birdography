import "leaflet/dist/leaflet.css";
import { Circle, CircleMarker, MapContainer, TileLayer, Tooltip } from "react-leaflet";
import ClickToPick from "@/components/ClickToPick";
import InvalidateOnResize from "@/components/InvalidateOnResize";
import Pin from "@/components/Pin";
import { plural } from "@/api";
import { spots, type Near, type Sighting } from "@/lib/near";
import { ATTRIBUTION, DEFAULT_CENTER, DEFAULT_ZOOM, OSM } from "@/map";

type Position = { lat: number; lon: number };

type Props = {
  position: Position | null;
  radius: Near["radius"];
  sightings: Sighting[];
  /** The user clicked somewhere else to look around, or dragged the pin there. */
  onPick: (position: Position) => void;
};

// Fixed colours, because the tiles stay light in the dark theme: emerald-700, amber-700 and slate-600.
const PHOTOGRAPHED = "#047857";
const MISSING = "#b45309";
const AREA = "#475569";

/** The zoom at which the whole circle fits a map about 400 px wide. */
const ZOOM: Record<Near["radius"], number> = { 10: 10, 25: 9, 50: 8 };

/** The area searched, a pin in its middle, and the spots where the listed species were seen: amber where one is still to photograph. */
export default function NearMap({ position, radius, sightings, onPick }: Props) {
  const center: [number, number] = position ? [position.lat, position.lon] : DEFAULT_CENTER;
  return (
    <div className="isolate overflow-hidden rounded-xl border">
      <MapContainer
        // Leaflet reads the centre and zoom only once: another area is another map.
        key={`${center.join()},${radius}`}
        center={center}
        zoom={position ? ZOOM[radius] : DEFAULT_ZOOM}
        className="h-52 lg:h-[26rem]"
      >
        <TileLayer url={OSM} attribution={ATTRIBUTION} />
        <InvalidateOnResize />
        <ClickToPick onPick={onPick} />
        {position && (
          <Circle
            center={center}
            radius={radius * 1000}
            pathOptions={{ color: AREA, weight: 1, fillOpacity: 0.05 }}
            interactive={false}
          />
        )}
        {position && <Pin position={position} title="Drag to look somewhere else" onMove={onPick} />}
        {spots(sightings).map((spot) => (
          <CircleMarker
            key={spot.key}
            center={[spot.lat, spot.lon]}
            radius={6}
            pathOptions={{ color: spot.missing > 0 ? MISSING : PHOTOGRAPHED }}
            // A click on a spot shows its name on a touch screen, and doesn't move the search there.
            bubblingMouseEvents={false}
          >
            <Tooltip>
              {spot.name}: {plural(spot.species, "species", "species")}
              {spot.missing > 0 && `, ${spot.missing} to photograph`}
            </Tooltip>
          </CircleMarker>
        ))}
      </MapContainer>
    </div>
  );
}
