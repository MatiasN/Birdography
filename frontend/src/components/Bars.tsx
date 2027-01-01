import type { ReactNode } from "react";
import { Link } from "react-router-dom";

/** One row of `Bars`: what it is, its numbers as text, how long its bar is, and where it leads. */
export type Bar = { label: string; text: ReactNode; value: number; to: string };

/** A list whose rows have a bar behind them, the longest for the highest value. The numbers are in the text. */
export default function Bars({ rows }: { rows: Bar[] }) {
  const longest = Math.max(1, ...rows.map(({ value }) => value));
  return (
    <ul className="space-y-1">
      {rows.map(({ label, text, value, to }) => (
        <li key={label}>
          <Link
            to={to}
            className="relative flex items-baseline gap-3 overflow-hidden rounded-lg px-2 py-2.5 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <span
              aria-hidden
              data-slot="bar"
              className="absolute inset-y-0 left-0 bg-primary/20"
              style={{ width: `${(value / longest) * 100}%` }}
            />
            <span className="relative font-medium tabular-nums">{label}</span>{" "}
            <span className="relative min-w-0 text-xs tabular-nums sm:text-sm">{text}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
