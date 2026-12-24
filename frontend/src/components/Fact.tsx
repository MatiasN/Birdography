import type { ReactNode } from "react";

/** A labelled value in the row of facts (a `<dl>`) at the top of a species' or a place's page. */
export default function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}
