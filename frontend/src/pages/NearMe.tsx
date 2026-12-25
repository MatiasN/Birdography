import { ArrowDownUpIcon, KeyRoundIcon, LocateFixedIcon, SearchXIcon } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import EmptyState from "@/components/EmptyState";
import ErrorAlert from "@/components/ErrorAlert";
import NearMap from "@/components/NearMap";
import PlaceFinder from "@/components/PlaceFinder";
import Segmented, { type SegmentedOption } from "@/components/Segmented";
import SightingRow from "@/components/SightingRow";
import { Button } from "@/components/ui/button";
import { api, ApiError, errorText, plural } from "@/api";
import { useMyPosition } from "@/hooks/useMyPosition";
import { DAYS, listed, RADII, readNear, writeNear, type Near, type Show, type Sighting } from "@/lib/near";

const SHOW: SegmentedOption<Show>[] = [
  { value: "all", label: "All" },
  { value: "missing", label: "Missing" },
  { value: "photographed", label: "Photographed" },
];
/** A choice between numbers: the control itself only knows text. */
function Numbers<T extends number>(props: {
  options: readonly T[];
  unit: string;
  label: string;
  value: T;
  onChange: (value: T) => void;
}) {
  const { options, unit, label, value, onChange } = props;
  return (
    <Segmented
      label={label}
      options={options.map((option) => ({ value: String(option), label: `${option} ${unit}` }))}
      value={String(value)}
      onChange={(next) => options.filter((option) => String(option) === next).forEach((option) => onChange(option))}
    />
  );
}

/** What eBird answered for one request (`query`); a newer one makes it stale. */
type Result = { query: string; sightings: Sighting[]; error: string | null; setup: boolean };

/** How to give the server an eBird key: nothing works here without one. */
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

/** The Near me tab: species reported to eBird around a position, and which are still to photograph (plan 0015). */
export default function NearMe() {
  const [params, setParams] = useSearchParams();
  const near = readNear(params);
  const { position, radius, days } = near;
  const [result, setResult] = useState<Result | null>(null);

  const set = useCallback(
    (changes: Partial<Near>) => setParams((now) => writeNear({ ...readNear(now), ...changes })),
    [setParams],
  );
  const look = useCallback((where: NonNullable<Near["position"]>) => set({ position: where }), [set]);
  const { locate, locating, problem } = useMyPosition(look);

  const query = position && `/near?lat=${position.lat}&lon=${position.lon}&radius=${radius}&days=${days}`;
  useEffect(() => {
    if (!query) return undefined;
    let current = true;
    api<Sighting[]>(query).then(
      (sightings) => current && setResult({ query, sightings, error: null, setup: false }),
      (failure: unknown) =>
        current &&
        setResult({
          query,
          sightings: [],
          error: errorText(failure, "Could not load the sightings"),
          setup: failure instanceof ApiError && failure.body.setup === true,
        }),
    );
    return () => {
      current = false;
    };
  }, [query]);

  const answer = result?.query === query ? result : null;
  const sightings = answer?.sightings ?? [];
  const shown = listed(sightings, near);
  const missing = sightings.filter(({ photos }) => photos === 0).length;
  const unlisted = sightings.length > 0 && sightings.every(({ species }) => species.id === null);

  return (
    <div className="flex flex-1 flex-col gap-5 p-4 md:p-6 xl:p-8">
      <div className="hidden items-center gap-3 md:flex">
        <h1 className="text-2xl font-semibold tracking-tight">Near me</h1>
      </div>

      <div className="flex flex-col gap-2 md:flex-row md:items-start">
        <Button onClick={locate} disabled={locating}>
          <LocateFixedIcon />
          {locating ? "Finding you…" : "Use my position"}
        </Button>
        <PlaceFinder onPick={look} />
      </div>
      <ErrorAlert message={problem} />

      <div className="grid gap-5 lg:grid-cols-[1fr_24rem] xl:grid-cols-[1fr_28rem]">
        <div className="space-y-2 lg:sticky lg:top-6 lg:order-2 lg:self-start">
          <NearMap position={position} radius={radius} sightings={shown} onPick={look} />
          <p className="text-xs text-muted-foreground">
            Click or tap the map to look somewhere else.
            {position && " Amber spots have a species you haven't photographed."}
          </p>
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          {!position && (
            <EmptyState icon={LocateFixedIcon} title="What's around you" heading="h2">
              The species reported to eBird lately around your position, or anywhere you search, each marked as
              photographed or not yet. eBird gets the position to about a kilometre, and nothing about you.
            </EmptyState>
          )}
          {position && (
            <div className="grid grid-cols-[minmax(0,5fr)_minmax(0,4fr)] gap-2">
              <Numbers
                label="Distance in kilometres"
                options={RADII}
                unit="km"
                value={radius}
                onChange={(next) => set({ radius: next })}
              />
              <Numbers
                label="Reported in the last days"
                options={DAYS}
                unit="d"
                value={days}
                onChange={(next) => set({ days: next })}
              />
              <div className="col-span-2">
                <Segmented label="Show" options={SHOW} value={near.show} onChange={(show) => set({ show })} />
              </div>
            </div>
          )}

          {position && !answer && <p className="text-sm text-muted-foreground">Asking eBird…</p>}
          {answer?.setup && <Setup />}
          {answer && !answer.setup && <ErrorAlert message={answer.error} />}

          {answer && !answer.error && (
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm text-muted-foreground">
                {plural(sightings.length, "species", "species")} in {days} days · {missing} missing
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
              These are eBird&apos;s own names: the species list isn&apos;t loaded on this server yet. Whoever runs it
              can load it with <code>import-taxonomy</code>.
            </p>
          )}
          {answer && !answer.error && shown.length === 0 && (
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

          {position && (
            <p className="text-xs text-muted-foreground">
              Sightings from{" "}
              <a href="https://ebird.org" target="_blank" rel="noreferrer" className="underline underline-offset-2">
                eBird.org
              </a>
              , Cornell Lab of Ornithology. A sighting is no promise: check a hotspot&apos;s access before you go.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
