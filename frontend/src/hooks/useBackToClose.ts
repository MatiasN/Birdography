import { useCallback } from "react";
import { useLocation, useNavigate } from "react-router-dom";

const isOpen = (state: unknown, name: string) =>
  typeof state === "object" && state !== null && "over" in state && state.over === name;

/**
 * Whether something covering the page is open, kept in the browser's history so that Back, on a phone above all, closes
 * it instead of leaving the page. Opening pushes an entry with the same address; closing goes back to the one before.
 */
export function useBackToClose(name: string) {
  const location = useLocation();
  const navigate = useNavigate();
  const open = useCallback(
    () => void navigate({ pathname: location.pathname, search: location.search }, { state: { over: name } }),
    [navigate, location.pathname, location.search, name],
  );
  const close = useCallback(() => void navigate(-1), [navigate]);
  return { isOpen: isOpen(location.state, name), open, close };
}
