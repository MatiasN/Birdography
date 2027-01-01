import Segmented, { type SegmentedOption } from "@/components/Segmented";
import { Button } from "@/components/ui/button";
import { RADII, type Near, type Radius, type Show } from "@/lib/near";

const SHOW: SegmentedOption<Show>[] = [
  { value: "all", label: "All" },
  { value: "missing", label: "Missing" },
  { value: "photographed", label: "Photographed" },
];

/** A choice between numbers: the control itself only knows text. */
export function Numbers<T extends number>(props: {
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

export type Choosing = { near: Near; set: (changes: Partial<Near>) => void };

/** How far to look (plan 0024). The browser's own slider: it works by touch and with the arrow keys as it is. */
export function Distance({ value, onChange }: { value: Radius; onChange: (radius: Radius) => void }) {
  return (
    <label className="flex items-center gap-3 text-sm">
      <span className="w-24 shrink-0 tabular-nums">Within {value} km</span>
      <input
        type="range"
        aria-label="Distance"
        aria-valuetext={`${value} km`}
        min={0}
        max={RADII.length - 1}
        value={RADII.indexOf(value)}
        onChange={(event) => onChange(RADII[Number(event.target.value)])}
        className="h-11 min-w-0 flex-1 cursor-pointer rounded-lg accent-primary outline-none focus-visible:ring-3 focus-visible:ring-ring"
      />
    </label>
  );
}

/** Looks within the next distance, where there is little or nothing within this one. Nothing beyond the last. */
export function Further({ near, set }: Choosing) {
  const next = RADII.find((radius) => radius > near.radius);
  if (next === undefined) return null;
  return (
    <Button variant="outline" size="sm" onClick={() => set({ radius: next })}>
      Try {next} km
    </Button>
  );
}

type ChoosingShow = { near: Pick<Near, "show">; set: (changes: { show: Show }) => void };

export function Showing({ near, set }: ChoosingShow) {
  return <Segmented label="Show" options={SHOW} value={near.show} onChange={(show) => set({ show })} />;
}
