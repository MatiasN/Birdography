import "leaflet/dist/leaflet.css";
import { CircleMarker, MapContainer, TileLayer } from "react-leaflet";
import InvalidateOnResize from "@/components/InvalidateOnResize";
import { ATTRIBUTION, OSM } from "@/map";
import type { Place } from "@/api";

/** Where a place is. The marker's colour is fixed because the tiles stay light (plan 0007 D9). */
export default function PlaceMap({ place }: { place: Place }) {
  return (
    <div className="isolate overflow-hidden rounded-xl border">
      <MapContainer center={[place.lat, place.lon]} zoom={13} className="h-56">
        <TileLayer url={OSM} attribution={ATTRIBUTION} />
        <InvalidateOnResize />
        <CircleMarker center={[place.lat, place.lon]} radius={8} pathOptions={{ color: "#047857" }} />
      </MapContainer>
    </div>
  );
}
