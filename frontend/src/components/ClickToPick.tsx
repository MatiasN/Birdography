import { useMapEvents } from "react-leaflet";

/** Tells where the map around it was clicked or tapped. */
export default function ClickToPick({ onPick }: { onPick: (position: { lat: number; lon: number }) => void }) {
  useMapEvents({ click: ({ latlng }) => onPick({ lat: latlng.lat, lon: latlng.wrap().lng }) });
  return null;
}
