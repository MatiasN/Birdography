import { LocateFixedIcon } from "lucide-react";
import { useCallback } from "react";
import { useSearchParams } from "react-router-dom";
import EmptyState from "@/components/EmptyState";
import ErrorAlert from "@/components/ErrorAlert";
import LatelyView from "@/components/LatelyView";
import LikelyView from "@/components/LikelyView";
import { Distance } from "@/components/NearChoices";
import NearMap from "@/components/NearMap";
import PlaceFinder from "@/components/PlaceFinder";
import Segmented, { type SegmentedOption } from "@/components/Segmented";
import { Button } from "@/components/ui/button";
import type { PlaceCount } from "@/api";
import { useAnswer } from "@/hooks/useAnswer";
import { useMyPosition } from "@/hooks/useMyPosition";
import { useSettled } from "@/hooks/useSettled";
import {
  listed,
  readNear,
  writeNear,
  type Likely,
  type Near,
  type Sighting,
  type Sources,
  type View,
} from "@/lib/near";

const VIEWS: SegmentedOption<View>[] = [
  { value: "usual", label: "Usual" },
  { value: "lately", label: "Seen lately" },
];

/** The Near me tab: the species around a position, usual there or seen lately, and which are still to photograph. */
export default function NearMe() {
  const [params, setParams] = useSearchParams();
  const near = readNear(params);
  const { position, days, month } = near;

  const set = useCallback(
    (changes: Partial<Near>) => setParams((now) => writeNear({ ...readNear(now), ...changes })),
    [setParams],
  );
  // The circle follows the slider at once; the address, and with it the question, when the slider rests.
  const setRadius = useCallback((next: Near["radius"]) => set({ radius: next }), [set]);
  const [radius, moveTo] = useSettled(near.radius, setRadius);
  const look = useCallback((where: NonNullable<Near["position"]>) => set({ position: where }), [set]);
  const { locate, locating, problem } = useMyPosition(look);
  const places = useAnswer<PlaceCount[]>("/photos/locations");

  // Until the server says whether it has live sightings, a link to them waits; without any, it shows what is usual.
  const sources = useAnswer<Sources>("/near/sources");
  const live = sources?.data?.live === true;
  const view = sources && !live ? "usual" : near.view;

  const area = position && `lat=${position.lat}&lon=${position.lon}&radius=${near.radius}`;
  const likely = useAnswer<Likely>(area && view === "usual" ? `/near/likely?${area}&month=${month}` : null);
  const lately = useAnswer<Sighting[]>(area && live && view === "lately" ? `/near?${area}&days=${days}` : null);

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
        <PlaceFinder places={places?.data ?? []} onPick={({ lat, lon }) => look({ lat, lon })} />
      </div>
      <ErrorAlert message={problem} />

      <div className="grid gap-5 lg:grid-cols-[1fr_24rem] xl:grid-cols-[1fr_28rem]">
        <div className="space-y-2 lg:sticky lg:top-6 lg:order-2 lg:self-start">
          <NearMap position={position} radius={radius} sightings={listed(lately?.data ?? [], near)} onPick={look} />
          <p className="text-xs text-muted-foreground">
            Click or tap the map{position && ", or drag the pin,"} to look somewhere else.
            {position && view === "lately" && " Amber spots have a species you haven't photographed."}
          </p>
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          {position ? (
            <>
              {live && (
                <Segmented label="Species" options={VIEWS} value={view} onChange={(next) => set({ view: next })} />
              )}
              <Distance value={radius} onChange={moveTo} />
              {view === "usual" ? (
                <LikelyView near={near} set={set} answer={likely} live={live} />
              ) : (
                <LatelyView near={near} set={set} answer={lately} />
              )}
            </>
          ) : (
            <EmptyState icon={LocateFixedIcon} title="What's around you" heading="h2">
              The species usually found around your position at this time of year, or anywhere you search, each marked
              as photographed or not yet. The position is sent to GBIF to about a kilometre, with nothing about you.
            </EmptyState>
          )}
        </div>
      </div>
    </div>
  );
}
