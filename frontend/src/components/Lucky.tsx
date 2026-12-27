import { CloverIcon } from "lucide-react";
import { useState } from "react";
import ErrorAlert from "@/components/ErrorAlert";
import Segmented, { type SegmentedOption } from "@/components/Segmented";
import { Seen } from "@/components/SightingRow";
import SpeciesRow from "@/components/SpeciesRow";
import { Button } from "@/components/ui/button";
import { errorText } from "@/api";
import { useAnswer } from "@/hooks/useAnswer";
import { defaults, filtered, LEVELS, MONTHS, type Likely, type Near, type Order, type Sighting } from "@/lib/near";

const WHICH: SegmentedOption<Order>[] = [
  { value: "latest", label: "Latest" },
  { value: "nearest", label: "Nearest" },
];

type Props = {
  near: Near;
  /** The usual species there, the most reported first. */
  species: Likely["species"];
  /** Whether the server can tell where it was seen lately. */
  live: boolean;
};

/** "Feeling lucky?": the most reported species the user is still missing and, this month and with live sightings,
 * its latest or nearest sighting. Those never change which species it is (plan 0016 §5). */
export default function Lucky({ near, species, live }: Props) {
  const [open, setOpen] = useState(false);
  const [which, setWhich] = useState<Order>("latest");
  const pick = filtered(species, "missing").at(0);
  const { position, radius, month, days } = near;
  // What was seen in the last days says nothing about another month.
  const ask = open && pick && position && live && month === defaults().month;
  // The question Seen lately asks, so the server has often kept the answer.
  const area = ask && `lat=${position.lat}&lon=${position.lon}&radius=${radius}&days=${days}`;
  const lately = useAnswer<Sighting[]>(area ? `/near?${area}` : null);
  const latest = lately?.data?.find((sighting) => sighting.species.id === pick?.species.id);
  // One more question to eBird, about this species only, so it is asked when wanted.
  const nearest = useAnswer<Sighting | null>(
    area && latest && which === "nearest" ? `/near/nearest?species_id=${latest.species.id}&${area}` : null,
  );
  if (!pick) return null;

  const seen = which === "latest" ? latest : nearest?.data;
  const failure = lately?.failure ?? nearest?.failure;
  const failed = Boolean(failure);
  const asking = ask && (!lately || (which === "nearest" && latest && !nearest));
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
          {latest && <Segmented label="Which sighting" options={WHICH} value={which} onChange={setWhich} />}
          {asking && <p className="text-sm text-muted-foreground">Asking eBird where it was seen lately…</p>}
          {failed && <ErrorAlert message={errorText(failure, "Could not load where it was seen lately")} />}
          {ask && !asking && !failed && (
            <p className="text-sm text-muted-foreground">
              {seen ? (
                <>
                  {which === "latest" ? "Last reported" : "Nearest report:"} <Seen sighting={seen} />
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
