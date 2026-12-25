import { ArrowDownUpIcon, KeyRoundIcon, SearchXIcon } from "lucide-react";
import EmptyState from "@/components/EmptyState";
import ErrorAlert from "@/components/ErrorAlert";
import { Distance, Numbers, Showing, type Choosing } from "@/components/NearChoices";
import SightingRow from "@/components/SightingRow";
import { Button } from "@/components/ui/button";
import { ApiError, errorText, plural } from "@/api";
import type { Answer } from "@/hooks/useAnswer";
import { DAYS, filtered, listed, type Sighting } from "@/lib/near";

/** How to give the server an eBird key: sightings need one. */
function Setup() {
  return (
    <EmptyState icon={KeyRoundIcon} title="One step left: an eBird key" heading="h2">
      Sightings come from eBird, which needs a free key for each server. Whoever runs this one can get it at{" "}
      <a href="https://ebird.org/api/keygen" target="_blank" rel="noreferrer" className="underline underline-offset-2">
        ebird.org/api/keygen
      </a>
      , add it to the server&apos;s <code>.env</code> file as <code>EBIRD_API_KEY</code>, and run{" "}
      <code>docker compose up -d</code>.
    </EmptyState>
  );
}

/** The species reported to eBird around the position lately, each with its latest sighting (plan 0015). */
export default function LatelyView({ near, set, answer }: Choosing & { answer: Answer<Sighting[]> | null }) {
  const sightings = answer?.data ?? [];
  const shown = listed(sightings, near);
  const missing = filtered(sightings, "missing").length;
  const unlisted = sightings.length > 0 && sightings.every(({ species }) => species.id === null);
  const setup = answer?.failure instanceof ApiError && answer.failure.body.setup === true;

  return (
    <>
      <div className="grid grid-cols-[minmax(0,5fr)_minmax(0,4fr)] gap-2">
        <Distance near={near} set={set} />
        <Numbers
          label="Reported in the last days"
          options={DAYS}
          unit="d"
          value={near.days}
          onChange={(days) => set({ days })}
        />
        <div className="col-span-2">
          <Showing near={near} set={set} />
        </div>
      </div>

      {!answer && <p className="text-sm text-muted-foreground">Asking eBird…</p>}
      {setup && <Setup />}
      {answer?.data === null && !setup && (
        <ErrorAlert message={errorText(answer.failure, "Could not load the sightings")} />
      )}

      {answer?.data && (
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground">
            {plural(sightings.length, "species", "species")} in {near.days} days · {missing} missing
          </p>
          <Button
            variant="ghost"
            size="sm"
            aria-label={
              near.order === "nearest" ? "Nearest first: change to latest" : "Latest first: change to nearest"
            }
            onClick={() => set({ order: near.order === "nearest" ? "latest" : "nearest" })}
          >
            <ArrowDownUpIcon aria-hidden="true" />
            {near.order === "nearest" ? "Nearest first" : "Latest first"}
          </Button>
        </div>
      )}
      {unlisted && (
        <p className="text-sm text-muted-foreground">
          These are eBird&apos;s own names: the species list isn&apos;t loaded on this server yet. Whoever runs it can
          load it with <code>import-species</code>.
        </p>
      )}
      {answer?.data && shown.length === 0 && (
        <EmptyState icon={SearchXIcon} title="Nothing to show here" heading="h2">
          {sightings.length === 0
            ? "Nobody reported a bird to eBird in this area. Try further away, or more days."
            : near.show === "missing"
              ? "You have photographed every species reported here. Well done!"
              : "You haven't photographed any of the species reported here yet."}
        </EmptyState>
      )}
      <ul aria-label="Species reported" className="space-y-2">
        {shown.map((sighting) => (
          <SightingRow key={sighting.species.ebird_code} sighting={sighting} />
        ))}
      </ul>

      <p className="text-xs text-muted-foreground">
        Sightings from{" "}
        <a href="https://ebird.org" target="_blank" rel="noreferrer" className="underline underline-offset-2">
          eBird.org
        </a>
        , Cornell Lab of Ornithology. A sighting is no promise: check a hotspot&apos;s access before you go.
      </p>
    </>
  );
}
