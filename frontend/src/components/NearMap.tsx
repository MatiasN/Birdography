import "leaflet/dist/leaflet.css";
import { latLng } from "leaflet";
import { useEffect } from "react";
import { Circle, CircleMarker, MapContainer, TileLayer, Tooltip, useMap } from "react-leaflet";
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

/** Moves the map so that the circle fills it, each time it is another circle. */
function Fit({ lat, lon, radius }: Position & { radius: number }) {
  const map = useMap();
  useEffect(() => {
    // Not animated: the circle can change many times a second while the slider moves.
    map.fitBounds(latLng(lat, lon).toBounds(2 * radius * 1000), { animate: false });
  }, [map, lat, lon, radius]);
  return null;
}

/** The area searched, a pin in its middle, and the spots where the listed species were seen: amber where one is still to photograph. */
export default function NearMap({ position, radius, sightings, onPick }: Props) {
  return (
    <div className="isolate overflow-hidden rounded-xl border">
      <MapContainer center={DEFAULT_CENTER} zoom={DEFAULT_ZOOM} className="h-52 lg:h-[26rem]">
        {/* Before the tiles, so that none are asked for where the map starts. */}
        {position && <Fit {...position} radius={radius} />}
        <TileLayer url={OSM} attribution={ATTRIBUTION} />
        <InvalidateOnResize />
        <ClickToPick onPick={onPick} />
        {position && (
          <Circle
            center={[position.lat, position.lon]}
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
