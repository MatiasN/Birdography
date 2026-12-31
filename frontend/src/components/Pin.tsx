import { divIcon, type DragEndEvent, type Marker as LeafletMarker } from "leaflet";
import { Marker } from "react-leaflet";

type Props = {
  position: { lat: number; lon: number };
  /** The tooltip: what dragging it does. */
  title: string;
  /** Dropped somewhere else. */
  onMove: (position: { lat: number; lon: number }) => void;
};

/** blue-700: a fixed colour, because the tiles stay light in the dark theme. */
const COLOR = "#1d4ed8";

/** One icon for good: a new one at every render would replace the pin's element, and drop it in the middle of a drag. */
const ICON = divIcon({
  className: "",
  iconSize: [36, 36],
  iconAnchor: [18, 34], // the pin's tip
  html:
    `<svg viewBox="0 0 24 24" class="size-full drop-shadow-md" fill="${COLOR}" stroke="white" stroke-width="1.5" aria-hidden="true">` +
    '<path d="M12 22.5C9 19 4.5 13.7 4.5 9a7.5 7.5 0 0 1 15 0c0 4.7-4.5 10-7.5 13.5Z"/><circle cx="12" cy="9" r="2.5" fill="white"/></svg>',
});

/** Marks a spot on a map, and can be dragged to another. */
export default function Pin({ position, title, onMove }: Props) {
  return (
    <Marker
      position={[position.lat, position.lon]}
      icon={ICON}
      title={title}
      draggable
      autoPan
      // It can only be dragged, so it isn't a button to stop at with Tab; the search works from the keyboard.
      keyboard={false}
      eventHandlers={{
        // Leaflet hands a click nobody listens for to the map below, which would move the pin to its own head.
        click: () => undefined,
        dragend: ({ target }: DragEndEvent) => {
          const pin: LeafletMarker = target;
          const dropped = pin.getLatLng();
          onMove({ lat: dropped.lat, lon: dropped.wrap().lng });
        },
      }}
    />
  );
}
