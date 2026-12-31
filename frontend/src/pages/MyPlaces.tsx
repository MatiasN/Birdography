import { MapPinIcon, MapPinOffIcon, PencilIcon, SearchXIcon } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import BackLink from "@/components/BackLink";
import EmptyState from "@/components/EmptyState";
import ErrorAlert from "@/components/ErrorAlert";
import PlaceNameForm from "@/components/PlaceNameForm";
import SearchBox from "@/components/SearchBox";
import { Button } from "@/components/ui/button";
import { fileUrl, placeName, plural, regionName, type Place } from "@/api";
import { useMyPlaces, type MyPlace } from "@/hooks/useMyPlaces";
import { dayLabel } from "@/lib/filters";
import { matchesText } from "@/lib/text";
import { cn } from "cn";

/** With no more places than this, they are all in view and need no search. */
const FEW = 8;

/** Outside the component, so it runs once, when the button is back. */
const focus = (button: HTMLButtonElement | null) => button?.focus();

function Row({ entry: { place, visits }, onRename }: { entry: MyPlace; onRename: (place: Place) => void }) {
  /** Null until the name was first edited: only then does the button take the focus back from the field. */
  const [editing, setEditing] = useState<boolean | null>(null);
  const where = place.region ? regionName(place.region) : "At sea";
  const when = [visits ? plural(visits.photos, "photo") : "No photos", visits?.last_day && dayLabel(visits.last_day)]
    .filter(Boolean)
    .join(" · ");
  return (
    <li className="flex items-center gap-3 rounded-xl border bg-card p-2 pr-3 text-card-foreground shadow-xs">
      {visits ? (
        <img
          src={fileUrl(visits.cover_photo_id)}
          alt=""
          loading="lazy"
          className="size-16 shrink-0 self-start rounded-lg bg-muted object-cover"
        />
      ) : (
        <span className="grid size-16 shrink-0 place-items-center self-start rounded-lg bg-muted text-muted-foreground">
          <MapPinIcon className="size-6" aria-hidden="true" />
        </span>
      )}
      <div className="min-w-0 flex-1 text-sm">
        {editing ? (
          <PlaceNameForm
            place={place}
            onCancel={() => setEditing(false)}
            onSaved={(saved) => {
              onRename(saved);
              setEditing(false);
            }}
          />
        ) : (
          <Link
            to={`/catalogue/places/${place.id}`}
            className={cn(
              "block truncate rounded-sm font-medium outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring",
              place.name === null && "text-muted-foreground italic",
            )}
          >
            {placeName(place)}
          </Link>
        )}
        <p className={cn("truncate text-xs text-muted-foreground", editing && "mt-2")}>{where}</p>
        <p className="truncate text-xs text-muted-foreground tabular-nums">{when}</p>
      </div>
      {!editing && (
        <Button
          variant={place.name === null ? "outline" : "ghost"}
          aria-label={place.name === null ? `Name it: ${where}, ${when}` : `Rename ${place.name}`}
          ref={editing === false ? focus : undefined}
          onClick={() => setEditing(true)}
        >
          <PencilIcon />
          {place.name === null ? "Name it" : <span className="max-sm:sr-only">Rename</span>}
        </Button>
      )}
    </li>
  );
}

/** The places as they were loaded: a renamed one keeps its spot in the list until the page is opened again. */
function List({ places }: { places: MyPlace[] }) {
  const [renamed, setRenamed] = useState<Record<number, Place>>({});
  const [search, setSearch] = useState("");
  const now = places.map((entry) => ({ ...entry, place: renamed[entry.place.id] ?? entry.place }));
  const shown = now.filter(({ place: { name, region } }) =>
    matchesText(search, name ?? "", region?.name, region?.country),
  );
  return (
    <>
      {places.length > FEW && (
        <SearchBox label="Search places" placeholder="Place, region or country" value={search} onChange={setSearch} />
      )}
      {shown.length === 0 ? (
        <EmptyState icon={SearchXIcon} title="No place matches" heading="h2">
          The search covers the names of places, regions and countries.
        </EmptyState>
      ) : (
        <ul aria-label="My places" className="space-y-2">
          {shown.map((entry) => (
            <Row
              key={entry.place.id}
              entry={entry}
              onRename={(place) => setRenamed((before) => ({ ...before, [place.id]: place }))}
            />
          ))}
        </ul>
      )}
    </>
  );
}

/** Every place of the user, to name or rename; opened from the profile (plan 0022). */
export default function MyPlaces() {
  const places = useMyPlaces();
  return (
    <div className="flex flex-1 flex-col p-4 md:p-6 xl:p-8">
      <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-5">
        <BackLink to="/profile">Profile</BackLink>
        <h1 className="text-2xl font-semibold tracking-tight">My places</h1>
        {places === "failed" ? (
          <ErrorAlert message="Could not load your places" />
        ) : places?.length === 0 ? (
          <EmptyState icon={MapPinOffIcon} title="No places yet" heading="h2">
            Photos are grouped by where they were taken. The first one with a position starts your first place.
          </EmptyState>
        ) : (
          places && <List places={places} />
        )}
      </div>
    </div>
  );
}
