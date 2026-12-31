import { SearchXIcon } from "lucide-react";
import { useState } from "react";
import EmptyState from "@/components/EmptyState";
import ErrorAlert from "@/components/ErrorAlert";
import { Showing } from "@/components/NearChoices";
import { GbifCredit, Unlisted } from "@/components/Reports";
import SearchBox from "@/components/SearchBox";
import SpeciesRow from "@/components/SpeciesRow";
import { errorText } from "@/api";
import type { Answer } from "@/hooks/useAnswer";
import type { Checklist } from "@/lib/checklist";
import { filtered, type Show } from "@/lib/near";
import { matchesText } from "@/lib/text";

type Props = { answer: Answer<Checklist> | null; show: Show; onShow: (show: Show) => void };

/** The species reported in a region, those the user photographed there and those still missing (plan 0016 §6). */
export default function ChecklistView({ answer, show, onShow }: Props) {
  const [search, setSearch] = useState("");
  if (!answer) {
    return (
      <p className="text-sm text-muted-foreground">
        Looking up the species of this region… The first time can take a few seconds.
      </p>
    );
  }
  if (!answer.data) return <ErrorAlert message={errorText(answer.failure, "Could not load the checklist")} />;

  const { species, unlisted } = answer.data;
  const regular = species.filter(({ rare }) => !rare);
  const rarities = species.filter(({ rare }) => rare);
  const found = (rows: typeof species) =>
    filtered(rows, show).filter((row) =>
      matchesText(
        search,
        row.species.name_en,
        row.species.name_en_us,
        row.species.name_pt,
        row.species.scientific_name,
      ),
    );
  const sections = [
    { label: "Regular species", rows: found(regular) },
    // A rarity isn't one to count as missing
    { label: "Rarities", rows: show === "missing" ? [] : found(rarities) },
  ].filter(({ rows }) => rows.length > 0);

  return (
    <>
      {species.length > 0 && (
        <>
          <p className="text-sm text-muted-foreground">
            {filtered(regular, "photographed").length} of {regular.length} photographed
            {rarities.length > 0 && ` · ${filtered(rarities, "photographed").length} of ${rarities.length} rarities`}
          </p>
          <div className="flex flex-col gap-2 md:flex-row md:items-center">
            <SearchBox
              label="Search this checklist"
              placeholder="English, Portuguese or Latin"
              value={search}
              onChange={setSearch}
            />
            <div className="md:ml-auto md:w-96">
              <Showing near={{ show }} set={(changes) => onShow(changes.show)} />
            </div>
          </div>
        </>
      )}
      <Unlisted species={species.length} unlisted={unlisted} />

      {sections.length === 0 && species.length + unlisted === 0 && (
        <EmptyState icon={SearchXIcon} title="No reports from here" heading="h2">
          Some regions are divided differently in the reports. Try the whole country.
        </EmptyState>
      )}
      {sections.length === 0 && species.length > 0 && (
        <EmptyState icon={SearchXIcon} title="Nothing to show here" heading="h2">
          {search.trim() !== ""
            ? "No species of this list matches the search."
            : show === "missing"
              ? "You have photographed every regular species of this region. Well done!"
              : "You haven't photographed any species in this region yet."}
        </EmptyState>
      )}

      {sections.map(({ label, rows }) => (
        <section key={label} aria-label={label} className="space-y-2">
          <h2 className="text-sm font-medium">
            {label} <span className="font-normal text-muted-foreground tabular-nums">{rows.length}</span>
          </h2>
          <ul className="grid grid-cols-1 gap-2 md:grid-cols-2 2xl:grid-cols-3">
            {rows.map((row) => (
              <SpeciesRow key={row.species.id} {...row} />
            ))}
          </ul>
        </section>
      ))}

      <p className="text-xs text-muted-foreground">
        The species reported here in the last ten years. Rarities, hardly ever reported, don&apos;t count as missing.{" "}
        <GbifCredit />
      </p>
    </>
  );
}
