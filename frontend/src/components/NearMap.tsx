import { divIcon, type DragEndEvent, type Marker as LeafletMarker } from "leaflet";
import "leaflet/dist/leaflet.css";
import { Circle, CircleMarker, MapContainer, Marker, TileLayer, Tooltip, useMapEvents } from "react-leaflet";
import InvalidateOnResize from "@/components/InvalidateOnResize";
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

// Fixed colours, because the tiles stay light in the dark theme: emerald-700, amber-700, slate-600 and blue-700.
const PHOTOGRAPHED = "#047857";
const MISSING = "#b45309";
const AREA = "#475569";
const PIN = "#1d4ed8";

/** One icon for good: a new one at every render would replace the pin's element, and drop it in the middle of a drag. */
const PIN_ICON = divIcon({
  className: "",
  iconSize: [36, 36],
  iconAnchor: [18, 34], // the pin's tip
  html:
    `<svg viewBox="0 0 24 24" class="size-full drop-shadow-md" fill="${PIN}" stroke="white" stroke-width="1.5" aria-hidden="true">` +
    '<path d="M12 22.5C9 19 4.5 13.7 4.5 9a7.5 7.5 0 0 1 15 0c0 4.7-4.5 10-7.5 13.5Z"/><circle cx="12" cy="9" r="2.5" fill="white"/></svg>',
});

/** The zoom at which the whole circle fits a map about 400 px wide. */
const ZOOM: Record<Near["radius"], number> = { 10: 10, 25: 9, 50: 8 };

function ClickToLook({ onPick }: Pick<Props, "onPick">) {
  useMapEvents({ click: ({ latlng }) => onPick({ lat: latlng.lat, lon: latlng.wrap().lng }) });
  return null;
}

/** Marks the spot looked at; dragging it looks somewhere else. */
function Pin({ center, onPick }: Pick<Props, "onPick"> & { center: [number, number] }) {
  return (
    <Marker
      position={center}
      icon={PIN_ICON}
      title="Drag to look somewhere else"
      draggable
      autoPan
      // It can only be dragged, so it isn't a button to stop at with Tab; the search works from the keyboard.
      keyboard={false}
      eventHandlers={{
        // Leaflet hands a click nobody listens for to the map below, which would move the search to the pin's head.
        click: () => undefined,
        dragend: ({ target }: DragEndEvent) => {
          const pin: LeafletMarker = target;
          const dropped = pin.getLatLng();
          onPick({ lat: dropped.lat, lon: dropped.wrap().lng });
        },
      }}
    />
  );
}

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
        <ClickToLook onPick={onPick} />
        {position && (
          <Circle
            center={center}
            radius={radius * 1000}
            pathOptions={{ color: AREA, weight: 1, fillOpacity: 0.05 }}
            interactive={false}
          />
        )}
        {position && <Pin center={center} onPick={onPick} />}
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
