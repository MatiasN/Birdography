import { BirdIcon, SearchIcon, SearchXIcon, UploadIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import EmptyState from "@/components/EmptyState";
import ErrorAlert from "@/components/ErrorAlert";
import Segmented, { type SegmentedOption } from "@/components/Segmented";
import SpeciesNames from "@/components/SpeciesNames";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api, fileUrl, plural, type SpeciesCount } from "@/api";

type Order = "taxonomic" | "recent" | "photos";

const ORDERS: SegmentedOption<Order>[] = [
  { value: "taxonomic", label: "Field guide" },
  { value: "recent", label: "Latest" },
  { value: "photos", label: "Most photos" },
];

/** Case-, accent- and hyphen-insensitive, as the API's species search: "garca real" finds "Garça-real". */
const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replaceAll("-", " ")
    .toLowerCase();

const matches = ({ species }: SpeciesCount, search: string) =>
  [species.name_en, species.name_pt, species.scientific_name].some(
    (name) => name !== null && fold(name).includes(fold(search.trim())),
  );

/** The API's order is the field guide's; the others keep it among equals. Species without a date come last. */
function sorted(list: SpeciesCount[], order: Order): SpeciesCount[] {
  if (order === "photos") return list.toSorted((a, b) => b.photos - a.photos);
  if (order === "recent") return list.toSorted((a, b) => (b.last_day ?? "").localeCompare(a.last_day ?? ""));
  return list;
}

function Card({ entry }: { entry: SpeciesCount }) {
  return (
    <Link
      to={`/species/${entry.species.id}`}
      className="overflow-hidden rounded-xl border bg-card text-card-foreground shadow-xs outline-none transition-shadow hover:shadow-md focus-visible:ring-3 focus-visible:ring-ring"
    >
      <img
        src={fileUrl(entry.cover_photo_id)}
        alt=""
        loading="lazy"
        className="aspect-[4/3] w-full bg-muted object-cover"
      />
      <span className="block space-y-1 px-3 py-2 text-sm">
        <SpeciesNames species={entry.species} />
        <span className="block text-xs text-muted-foreground tabular-nums">{plural(entry.photos, "photo")}</span>
      </span>
    </Link>
  );
}

/** The Species tab: every species the user has photographed, each leading to its page (plan 0012). */
export default function SpeciesList() {
  const [list, setList] = useState<SpeciesCount[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [order, setOrder] = useState<Order>("taxonomic");

  useEffect(() => {
    api<SpeciesCount[]>("/photos/species").then(setList, () => setError("Could not load your species"));
  }, []);

  const shown = sorted(
    (list ?? []).filter((entry) => matches(entry, search)),
    order,
  );

  return (
    <div className="flex flex-1 flex-col gap-5 p-4 md:p-6 xl:p-8">
      <div className="hidden items-center gap-3 md:flex">
        <h1 className="text-2xl font-semibold tracking-tight">Species</h1>
        {list && (
          <span className="text-sm text-muted-foreground">
            {plural(list.length, "species", "species")} photographed
          </span>
        )}
      </div>

      <ErrorAlert message={error} />

      {list?.length === 0 && (
        <EmptyState
          icon={BirdIcon}
          title="No species yet."
          heading="h2"
          action={
            <Button asChild>
              <Link to="/upload">
                <UploadIcon />
                Upload photos
              </Link>
            </Button>
          }
        >
          Every species you photograph gets a page here, with its photos and its names in English, Portuguese and Latin.
          Pick the species while you upload, or later in a photo&apos;s details.
        </EmptyState>
      )}

      {list && list.length > 0 && (
        <div className="flex flex-col gap-2 md:flex-row md:items-center">
          <div className="relative md:w-80">
            <SearchIcon
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              type="search"
              aria-label="Search your species"
              placeholder="English, Portuguese or Latin"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="pl-9"
            />
          </div>
          <div className="md:ml-auto md:w-96">
            <Segmented options={ORDERS} value={order} onChange={setOrder} label="Order" />
          </div>
        </div>
      )}

      {list && list.length > 0 && shown.length === 0 && (
        <EmptyState icon={SearchXIcon} title="No species of yours matches" heading="h2">
          The search covers the species you have photographed.
        </EmptyState>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
        {shown.map((entry) => (
          <Card key={entry.species.id} entry={entry} />
        ))}
      </div>
    </div>
  );
}
