import { BirdIcon, SearchXIcon, UploadIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import ChecklistView from "@/components/ChecklistView";
import { CARD_GRID } from "@/components/CoverCard";
import EmptyState from "@/components/EmptyState";
import ErrorAlert from "@/components/ErrorAlert";
import RegionPicker from "@/components/RegionPicker";
import SearchBox from "@/components/SearchBox";
import Segmented, { type SegmentedOption } from "@/components/Segmented";
import SpeciesCard from "@/components/SpeciesCard";
import { Button } from "@/components/ui/button";
import { api, plural, type SpeciesCount } from "@/api";
import { useAnswer } from "@/hooks/useAnswer";
import type { Checklist } from "@/lib/checklist";
import { readShow } from "@/lib/near";
import { matchesText } from "@/lib/text";

type Order = "taxonomic" | "recent" | "photos";

const ORDERS: SegmentedOption<Order>[] = [
  { value: "taxonomic", label: "Field guide" },
  { value: "recent", label: "Latest" },
  { value: "photos", label: "Most photos" },
];

const matches = ({ species }: SpeciesCount, search: string) =>
  matchesText(search, species.name_en, species.name_en_us, species.name_pt, species.scientific_name);

/** The API's order is the field guide's; the others keep it among equals. Species without a date come last. */
function sorted(list: SpeciesCount[], order: Order): SpeciesCount[] {
  if (order === "photos") return list.toSorted((a, b) => b.photos - a.photos);
  if (order === "recent") return list.toSorted((a, b) => (b.last_day ?? "").localeCompare(a.last_day ?? ""));
  return list;
}

/** Every species the user has photographed, each leading to its page (plan 0012). */
function Everywhere() {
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
    <>
      {list && list.length > 0 && (
        <p className="text-sm text-muted-foreground">{plural(list.length, "species", "species")} photographed</p>
      )}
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
          <SearchBox
            label="Search your species"
            placeholder="English, Portuguese or Latin"
            value={search}
            onChange={setSearch}
          />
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

      <div className={CARD_GRID}>
        {shown.map((entry) => (
          <SpeciesCard key={entry.species.id} entry={entry} />
        ))}
      </div>
    </>
  );
}

/**
 * The Species tab: the species photographed anywhere, or the checklist of a region (plan 0016 §6), kept in the URL:
 * `?region=PT-11&show=missing`.
 */
export default function SpeciesList() {
  const [params, setParams] = useSearchParams();
  const region = params.get("region") || null;
  const show = readShow(params);
  const answer = useAnswer<Checklist>(region && `/checklists/${encodeURIComponent(region)}`);

  return (
    <div className="flex flex-1 flex-col gap-5 p-4 md:p-6 xl:p-8">
      <div className="flex items-center gap-3">
        <h1 className="hidden text-2xl font-semibold tracking-tight md:block">Species</h1>
        <RegionPicker
          region={region}
          known={answer?.data?.region ?? null}
          onPick={(picked) => setParams(picked === null ? {} : { ...Object.fromEntries(params), region: picked })}
        />
      </div>
      {region === null ? (
        <Everywhere />
      ) : (
        <ChecklistView
          key={region}
          answer={answer}
          show={show}
          onShow={(next) => setParams(next === "all" ? { region } : { region, show: next })}
        />
      )}
    </div>
  );
}
