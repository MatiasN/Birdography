import Segmented, { type SegmentedOption } from "@/components/Segmented";
import { RADII, type Near, type Show } from "@/lib/near";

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

export function Distance({ near, set }: Choosing) {
  return (
    <Numbers
      label="Distance in kilometres"
      options={RADII}
      unit="km"
      value={near.radius}
      onChange={(radius) => set({ radius })}
    />
  );
}

type ChoosingShow = { near: Pick<Near, "show">; set: (changes: { show: Show }) => void };

export function Showing({ near, set }: ChoosingShow) {
  return <Segmented label="Show" options={SHOW} value={near.show} onChange={(show) => set({ show })} />;
}
