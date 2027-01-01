import type { ComponentProps } from "react";
import { cn } from "cn";

type Props = Omit<ComponentProps<"button">, "type" | "className"> & { selected: boolean };

/** One of several to pick from, in a filter's popover or a form. */
export default function Choice({ selected, ...props }: Props) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={cn(
        "flex w-full items-center justify-between gap-4 rounded-md px-2 py-1.5 text-left text-sm outline-none hover:bg-accent focus-visible:bg-accent",
        selected && "font-medium text-primary",
      )}
      {...props}
    />
  );
}
