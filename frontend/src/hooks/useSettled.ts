import { useEffect, useState } from "react";

/** How long a control has to rest before its value counts. */
const REST_MS = 400;

/**
 * For a control that passes many values on its way to one, such as a slider: the value to show, which follows every
 * move, and what to call on each. `save` gets only the one it rests on. `saved` is what shows otherwise.
 */
export function useSettled<T>(saved: T, save: (value: T) => void): [T, (value: T) => void] {
  const [moved, setMoved] = useState<{ to: T } | null>(null);
  // The move counts until another value is saved, not just until `save` is called: that can take a moment to show,
  // and the control would jump back meanwhile.
  const [before, setBefore] = useState(saved);
  if (before !== saved) {
    setBefore(saved);
    setMoved(null);
  }
  useEffect(() => {
    if (!moved || moved.to === saved) return undefined;
    const timer = setTimeout(() => save(moved.to), REST_MS);
    return () => clearTimeout(timer);
  }, [moved, saved, save]);
  return [moved ? moved.to : saved, (to) => setMoved({ to })];
}
