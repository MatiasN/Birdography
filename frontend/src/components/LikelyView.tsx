import { SearchXIcon } from "lucide-react";
import EmptyState from "@/components/EmptyState";
import ErrorAlert from "@/components/ErrorAlert";
import Lucky from "@/components/Lucky";
import { Distance, Showing, type Choosing } from "@/components/NearChoices";
import SpeciesRow from "@/components/SpeciesRow";
import { errorText, plural } from "@/api";
import type { Answer } from "@/hooks/useAnswer";
import { filtered, LEVELS, MONTHS, type Likely } from "@/lib/near";

type Props = Choosing & { answer: Answer<Likely> | null; live: boolean };

/** The species usually found around the position in a month, the likeliest first (plan 0016 §3). */
export default function LikelyView({ near, set, answer, live }: Props) {
  const species = answer?.data?.species ?? [];
  const unlisted = answer?.data?.unlisted ?? 0;
  const shown = filtered(species, near.show);
  const missing = filtered(species, "missing").length;
  const month = MONTHS[near.month - 1];

  return (
    <>
      <div className="grid grid-cols-[minmax(0,5fr)_minmax(0,4fr)] gap-2">
        <Distance near={near} set={set} />
        <select
          aria-label="Month"
          value={near.month}
          onChange={(event) => set({ month: Number(event.target.value) })}
          className="w-full rounded-lg border bg-background px-3 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring"
        >
          {MONTHS.map((name, index) => (
            <option key={name} value={index + 1}>
              {name}
            </option>
          ))}
        </select>
        <div className="col-span-2">
          <Showing near={near} set={set} />
        </div>
      </div>

      {!answer && <p className="text-sm text-muted-foreground">Looking up what is usual here…</p>}
      {answer?.data === null && (
        <ErrorAlert message={errorText(answer.failure, "Could not load the species usually found here")} />
      )}
      {answer?.data && (
        <p className="text-sm text-muted-foreground">
          {plural(species.length, "species", "species")} in {month} · {missing} missing
        </p>
      )}
      {unlisted > 0 && (
        <p className="text-sm text-muted-foreground">
          {species.length === 0 ? (
            <>
              {plural(unlisted, "species", "species")} reported here, but the species list isn&apos;t loaded on this
              server yet. Whoever runs it can load it with <code>import-species</code>.
            </>
          ) : (
            `${unlisted} more reported here ${unlisted === 1 ? "isn't" : "aren't"} in the species list.`
          )}
        </p>
      )}
      {answer?.data && shown.length === 0 && unlisted + species.length === 0 && (
        <EmptyState icon={SearchXIcon} title="Nothing to show here" heading="h2">
          No reports from this area in {month}. Try further away, or another month.
        </EmptyState>
      )}
      {species.length > 0 && shown.length === 0 && (
        <EmptyState icon={SearchXIcon} title="Nothing to show here" heading="h2">
          {near.show === "missing"
            ? "You have photographed every species usually found here. Well done!"
            : "You haven't photographed any of the species usually found here yet."}
        </EmptyState>
      )}

      <Lucky near={near} species={species} live={live} />

      {LEVELS.map(({ level, label }) => {
        const rows = shown.filter(({ likely }) => likely === level);
        return (
          rows.length > 0 && (
            <section key={level} aria-label={label} className="space-y-2">
              <h2 className="text-sm font-medium">
                {label} <span className="font-normal text-muted-foreground tabular-nums">{rows.length}</span>
              </h2>
              <ul className="space-y-2">
                {rows.map((row) => (
                  <SpeciesRow key={row.species.id} {...row} />
                ))}
              </ul>
            </section>
          )
        );
      })}

      <p className="text-xs text-muted-foreground">
        What is usual here, from the last ten years, not what is here today. Common, easily seen birds are reported
        more, so take the order as a guide. Data: eBird Observation Dataset, Cornell Lab of Ornithology, via{" "}
        <a
          href="https://doi.org/10.15468/aomfnb"
          target="_blank"
          rel="noreferrer"
          className="underline underline-offset-2"
        >
          GBIF
        </a>
        , CC BY 4.0.
      </p>
    </>
  );
}
