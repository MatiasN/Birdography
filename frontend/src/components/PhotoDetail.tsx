import "leaflet/dist/leaflet.css";
import { GitMergeIcon, MapPinIcon, PlusIcon, StarIcon, XIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { CircleMarker, MapContainer, TileLayer } from "react-leaflet";
import { Link } from "react-router-dom";
import { cn } from "cn";
import ErrorAlert from "@/components/ErrorAlert";
import { Button } from "@/components/ui/button";
import {
  api,
  fileSize,
  fileUrl,
  json,
  offsetLabel,
  placeName,
  position,
  regionName,
  type Photo,
  type Species,
} from "@/api";
import { useBackToClose } from "@/hooks/useBackToClose";
import { useSave } from "@/hooks/useSave";
import { useSpeciesNames } from "@/hooks/useSpeciesNames";
import InvalidateOnResize from "@/components/InvalidateOnResize";
import SpeciesNames from "@/components/SpeciesNames";
import SpeciesPicker from "@/components/SpeciesPicker";
import SpotPicker, { type Spot } from "@/components/SpotPicker";
import { ATTRIBUTION, DEFAULT_CENTER, DEFAULT_ZOOM, OSM } from "@/map";

type Props = {
  photo: Photo;
  onChange: (photo: Photo) => void;
};

// The marker on the light OSM tiles (D9), so a fixed colour rather than a theme one: emerald-700.
const SAVED = "#047857";

function positionText(photo: Photo): string {
  if (!position(photo)) return "No position. Choose where this photo was taken on the map.";
  return photo.point_manual ? "Position chosen by you." : "Position from the camera's GPS.";
}

/** 0.002 -> "1/500 s", 2 -> "2 s". */
const shutterText = (seconds: number) => (seconds >= 1 ? `${seconds} s` : `1/${Math.round(1 / seconds)} s`);

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[6.5rem_1fr] gap-2 py-1.5">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="flex flex-wrap gap-x-1.5">{children}</dd>
    </div>
  );
}

/** The photo's species: shown, added with the picker, removed, and starred to be their picture; each change saved at once. */
function SpeciesSection({ photo, onChange }: Props) {
  const { name } = useSpeciesNames();
  const [adding, setAdding] = useState(false);
  const [merging, setMerging] = useState<number | null>(null); // the hand-added species being merged
  const { saving, error, run } = useSave();
  const ids = photo.species.map((s) => s.id);

  const save = (next: number[]) =>
    run(
      async () => onChange(await api<Photo>(`/photos/${photo.id}`, json("PATCH", { species_ids: next }))),
      "Could not save the species",
    );

  /** Make this photo the picture of one of its species, or go back to the newest one (plan 0021). */
  const star = (species: Species) =>
    run(async () => {
      const method = photo.favourite_of.includes(species.id) ? "DELETE" : "PUT";
      onChange(await api<Photo>(`/photos/${photo.id}/favourite/${species.id}`, { method }));
    }, "Could not save the favourite");

  /** Merge a hand-added species into the one it really is (plan 0009 D11a), then show the photo as it is now. */
  const merge = (source: Species, target: Species) =>
    run(async () => {
      await api<Species>(`/species/${source.id}/merge-into/${target.id}`, { method: "POST" });
      setMerging(null);
      onChange(await api<Photo>(`/photos/${photo.id}`));
    }, "Could not merge the species");

  return (
    <section className="space-y-2">
      <h3 className="font-medium">Species</h3>
      {photo.species.length === 0 ? (
        <p className="text-muted-foreground italic">No species yet</p>
      ) : (
        <ul className="space-y-2">
          {photo.species.map((species) => (
            <li key={species.id} className="rounded-lg border bg-background px-3 py-2">
              <div className="flex items-center gap-3">
                <Link
                  to={`/species/${species.id}`}
                  className="min-w-0 flex-1 rounded-sm outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring"
                >
                  <SpeciesNames species={species} />
                </Link>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Use as the picture of ${name(species)}`}
                  title={`Use as the picture of ${name(species)}`}
                  aria-pressed={photo.favourite_of.includes(species.id)}
                  disabled={saving}
                  onClick={() => void star(species)}
                >
                  <StarIcon className={cn(photo.favourite_of.includes(species.id) && "fill-current text-primary")} />
                </Button>
                {species.ebird_code === null && !species.taxon_order && (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Merge ${name(species)} into another species`}
                    aria-expanded={merging === species.id}
                    disabled={saving}
                    onClick={() => setMerging(merging === species.id ? null : species.id)}
                  >
                    <GitMergeIcon />
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Remove ${name(species)}`}
                  disabled={saving}
                  onClick={() => void save(ids.filter((id) => id !== species.id))}
                >
                  <XIcon />
                </Button>
              </div>
              {merging === species.id && (
                <div className="mt-2 space-y-2 border-t pt-2">
                  <p className="text-xs text-muted-foreground">
                    Added by hand. If it is a species of the list, pick it: every photo of “{name(species)}”, in every
                    account, moves to it, and “{name(species)}” goes to the trash.
                  </p>
                  <SpeciesPicker
                    label={`Species ${name(species)} really is`}
                    allowCreate={false}
                    focusOnMount
                    exclude={[species.id]}
                    onPick={(target) => void merge(species, target)}
                  />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {adding ? (
        <div className="flex items-start gap-2">
          <SpeciesPicker
            className="flex-1"
            label="Add species"
            focusOnMount
            exclude={ids}
            onPick={(species) => {
              setAdding(false);
              void save([...ids, species.id]);
            }}
          />
          <Button variant="ghost" onClick={() => setAdding(false)}>
            Done
          </Button>
        </div>
      ) : (
        <Button variant="outline" size="sm" disabled={saving} onClick={() => setAdding(true)}>
          <PlusIcon />
          Add species
        </Button>
      )}

      <ErrorAlert message={error} />
    </section>
  );
}

/** Metadata of one photo and where it was taken, which a full-screen map changes (plan 0020). */
export default function PhotoDetail({ photo, onChange }: Props) {
  const picker = useBackToClose("spot");
  const { saving, error, run } = useSave();

  const save = async (where: (Spot & { place_name?: string }) | { lat: null; lon: null }) =>
    onChange(await api<Photo>(`/photos/${photo.id}`, json("PATCH", where)));

  const current = position(photo);
  const center = current ?? DEFAULT_CENTER;
  const taken = photo.taken_at_local ? new Date(photo.taken_at_local).toLocaleString() : "No date";
  const original = photo.files.find((file) => file.kind === "original");
  const settings = [
    photo.iso !== null && `ISO ${photo.iso}`,
    photo.aperture !== null && `f/${photo.aperture}`,
    photo.shutter_seconds !== null && shutterText(photo.shutter_seconds),
    photo.focal_length_mm !== null && `${photo.focal_length_mm} mm`,
  ].filter((part) => part !== false);

  return (
    <div>
      <img src={fileUrl(photo.id, "preview")} alt="" className="aspect-[3/2] w-full bg-muted object-contain" />

      <div className="space-y-6 p-4 text-sm">
        <SpeciesSection photo={photo} onChange={onChange} />

        <section>
          <h3 className="mb-1 font-medium">Details</h3>
          <dl className="divide-y">
            <Row label="Taken">
              <span>
                {taken}
                {photo.taken_offset_minutes !== null && (
                  <span className="text-muted-foreground"> ({offsetLabel(photo.taken_offset_minutes)})</span>
                )}
                {photo.taken_at_manual && <span className="text-muted-foreground"> · set by you</span>}
              </span>
            </Row>
            {photo.camera && <Row label="Camera">{photo.camera}</Row>}
            {photo.lens && <Row label="Lens">{photo.lens}</Row>}
            {settings.length > 0 && (
              <Row label="Settings">
                {settings.map((part, i) => (
                  <span key={part}>
                    {i > 0 && <span className="text-muted-foreground">· </span>}
                    <span>{part}</span>
                  </span>
                ))}
              </Row>
            )}
            {photo.keywords.length > 0 && <Row label="Keywords">{photo.keywords.join(", ")}</Row>}
            {original && (
              <Row label="File">
                {original.format.toUpperCase()}
                {original.width !== null && original.height !== null && `, ${original.width} × ${original.height}`}
                {` · ${fileSize(original.size_bytes)}`}
              </Row>
            )}
          </dl>
        </section>

        <section className="space-y-2">
          <h3 className="font-medium">Where</h3>
          {(photo.location || photo.region) && (
            <p>
              {photo.location && (
                <Link
                  to={`/catalogue/places/${photo.location.id}`}
                  className="rounded-sm underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring"
                >
                  {placeName(photo.location)}
                </Link>
              )}
              {photo.location && photo.region && " · "}
              {photo.region && regionName(photo.region)}
            </p>
          )}
          <p className="text-muted-foreground">{positionText(photo)}</p>
          <div className="relative isolate overflow-hidden rounded-lg border">
            {/* A picture of the spot: the button over it takes every click, so a finger scrolls the page, not the map. */}
            <MapContainer
              key={center.join()} // Leaflet reads the centre only once
              center={center}
              zoom={current ? 12 : DEFAULT_ZOOM}
              zoomControl={false}
              keyboard={false}
              className="h-56"
            >
              <TileLayer url={OSM} attribution={ATTRIBUTION} />
              <InvalidateOnResize />
              {current && <CircleMarker center={current} radius={7} pathOptions={{ color: SAVED }} />}
            </MapContainer>
            <button
              type="button"
              aria-label="Open the map"
              onClick={picker.open}
              className="absolute inset-0 z-[1001] rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-inset"
            />
          </div>

          <ErrorAlert message={error} />

          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={picker.open}>
              <MapPinIcon />
              {current ? "Change" : "Choose on the map"}
            </Button>
            {photo.point_manual && (
              <Button
                variant="ghost"
                disabled={saving}
                onClick={() => void run(() => save({ lat: null, lon: null }), "Could not save the position")}
              >
                Remove my position
              </Button>
            )}
          </div>
        </section>
      </div>

      {picker.isOpen && (
        <SpotPicker
          title="Where it was taken"
          start={current && { lat: current[0], lon: current[1] }}
          onClose={picker.close}
          onUse={async (spot, name) => {
            await save(name === null ? spot : { ...spot, place_name: name });
            picker.close();
          }}
        />
      )}
    </div>
  );
}
