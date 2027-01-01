import { SearchXIcon } from "lucide-react";
import EmptyState from "@/components/EmptyState";
import ErrorAlert from "@/components/ErrorAlert";
import Lucky from "@/components/Lucky";
import { Further, Showing, type Choosing } from "@/components/NearChoices";
import { GbifCredit, Unlisted } from "@/components/Reports";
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
  const few = species.some(({ likely }) => likely === null);

  return (
    <>
      <div className="grid gap-2">
        <select
          aria-label="Month"
          value={near.month}
          onChange={(event) => set({ month: Number(event.target.value) })}
          className="h-11 w-full rounded-lg border bg-background px-3 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring"
        >
          {MONTHS.map((name, index) => (
            <option key={name} value={index + 1}>
              {name}
            </option>
          ))}
        </select>
        <Showing near={near} set={set} />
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
      <Unlisted species={species.length} unlisted={unlisted} />
      {few && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <p>Few reports within {near.radius} km, so this can&apos;t say how likely each is.</p>
          <Further near={near} set={set} />
        </div>
      )}
      {answer?.data && shown.length === 0 && unlisted + species.length === 0 && (
        <EmptyState
          icon={SearchXIcon}
          title="Nothing to show here"
          heading="h2"
          action={<Further near={near} set={set} />}
        >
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

      {few && shown.length > 0 && (
        <ul aria-label="Species usually found" className="space-y-2">
          {shown.map((row) => (
            <SpeciesRow key={row.species.id} {...row} />
          ))}
        </ul>
      )}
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
        more, so take the order as a guide. <GbifCredit />
      </p>
    </>
  );
}
