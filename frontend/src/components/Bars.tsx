import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { cn } from "cn";

/** One row of `Bars`: what it is, its numbers as text, how long its bar is, and where it leads, if anywhere. */
export type Bar = { label: string; text: ReactNode; value: number; to?: string };

const ROW = "relative flex flex-wrap items-baseline gap-x-3 overflow-hidden rounded-lg px-2 py-2.5";

/** A list whose rows have a bar behind them, the longest for the highest value. The numbers are in the text. */
export default function Bars({ rows }: { rows: Bar[] }) {
  const longest = Math.max(1, ...rows.map(({ value }) => value));
  return (
    <ul className="space-y-1">
      {rows.map(({ label, text, value, to }) => {
        const content = (
          <>
            <span
              aria-hidden
              data-slot="bar"
              className="absolute inset-y-0 left-0 bg-primary/20"
              style={{ width: `${(value / longest) * 100}%` }}
            />
            <span className="relative min-w-0 font-medium wrap-anywhere tabular-nums">{label}</span>{" "}
            <span className="relative min-w-0 text-xs tabular-nums sm:text-sm">{text}</span>
          </>
        );
        return (
          <li key={to ?? label}>
            {to ? (
              <Link
                to={to}
                className={cn(ROW, "outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50")}
              >
                {content}
              </Link>
            ) : (
              <div className={ROW}>{content}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
