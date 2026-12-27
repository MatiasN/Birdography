import { CloverIcon } from "lucide-react";
import { useState } from "react";
import ErrorAlert from "@/components/ErrorAlert";
import { Seen } from "@/components/SightingRow";
import SpeciesRow from "@/components/SpeciesRow";
import { Button } from "@/components/ui/button";
import { errorText } from "@/api";
import { useAnswer } from "@/hooks/useAnswer";
import { defaults, filtered, LEVELS, MONTHS, type Likely, type Near, type Sighting } from "@/lib/near";

type Props = {
  near: Near;
  /** The usual species there, the most reported first. */
  species: Likely["species"];
  /** Whether the server can tell where it was seen lately. */
  live: boolean;
};

/** "Feeling lucky?": the most reported species the user is still missing and, this month and with live sightings,
 * where it was last seen. Those never change which species it is (plan 0016 §5). */
export default function Lucky({ near, species, live }: Props) {
  const [open, setOpen] = useState(false);
  const pick = filtered(species, "missing").at(0);
  const { position, radius, month, days } = near;
  // What was seen in the last days says nothing about another month.
  const ask = open && pick && position && live && month === defaults().month;
  // The question Seen lately asks, so the server has often kept the answer.
  const lately = useAnswer<Sighting[]>(
    ask ? `/near?lat=${position.lat}&lon=${position.lon}&radius=${radius}&days=${days}` : null,
  );
  if (!pick) return null;

  const seen = lately?.data?.find((sighting) => sighting.species.id === pick.species.id);
  return (
    <div className="space-y-2">
      <Button variant="outline" aria-expanded={open} onClick={() => setOpen(!open)}>
        <CloverIcon aria-hidden="true" />
        Feeling lucky?
      </Button>
      {open && (
        <section aria-label="Feeling lucky" className="space-y-2">
          <p className="text-sm text-muted-foreground">
            Of the species you haven&apos;t photographed, the most reported here in {MONTHS[month - 1]}:
          </p>
          <ul>
            <SpeciesRow {...pick}>{LEVELS.find(({ level }) => level === pick.likely)?.label}</SpeciesRow>
          </ul>
          {ask && !lately && <p className="text-sm text-muted-foreground">Asking eBird where it was seen lately…</p>}
          {lately?.data === null && (
            <ErrorAlert message={errorText(lately.failure, "Could not load where it was seen lately")} />
          )}
          {lately?.data && (
            <p className="text-sm text-muted-foreground">
              {seen ? (
                <>
                  Last reported <Seen sighting={seen} />
                </>
              ) : (
                `Not reported here in the last ${days} days`
              )}
              , according to{" "}
              <a href="https://ebird.org" target="_blank" rel="noreferrer" className="underline underline-offset-2">
                eBird.org
              </a>
              .
            </p>
          )}
        </section>
      )}
    </div>
  );
}
