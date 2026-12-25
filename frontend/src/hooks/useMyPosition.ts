import { useCallback, useState } from "react";

const PROBLEMS: Record<number, string> = {
  1: "Your browser didn't share your position. Allow it for this site, or search for a place.",
  2: "Your device doesn't know where it is right now. Search for a place instead.",
  3: "Finding your position took too long. Try again, or search for a place.",
};

/**
 * Asks the browser where the user is, once per call. Browsers only answer pages served over HTTPS or from
 * localhost, so an install opened by its network address gets told that instead of a silent refusal.
 */
export function useMyPosition(onFound: (position: { lat: number; lon: number }) => void) {
  const [locating, setLocating] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const locate = useCallback(() => {
    if (!window.isSecureContext) {
      setProblem("Browsers only share your position with sites served over HTTPS. Search for a place instead.");
      return;
    }
    setProblem(null);
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLocating(false);
        onFound({ lat: coords.latitude, lon: coords.longitude });
      },
      (error) => {
        setLocating(false);
        setProblem(PROBLEMS[error.code]);
      },
      { timeout: 15_000, maximumAge: 5 * 60_000 },
    );
  }, [onFound]);

  return { locate, locating, problem };
}
