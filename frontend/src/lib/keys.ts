import type { KeyboardEvent } from "react";

/** For a field or button of a form opened inside a panel: Escape leaves the form, and the panel stays open. */
export const onEscape = (leave: () => void) => (event: KeyboardEvent) => {
  if (event.key !== "Escape") return;
  event.preventDefault(); // the panel closes on one nobody handled
  leave();
};
