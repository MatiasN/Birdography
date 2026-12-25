import { useEffect, useState } from "react";
import { api } from "@/api";

/** `data` is null when the API refused or failed; `failure` says why. */
export type Answer<T> = { query: string; data: T | null; failure: unknown };

/** What the API answers to `GET query`, or null until it does; a newer question makes an older answer stale. */
export function useAnswer<T>(query: string | null): Answer<T> | null {
  const [answer, setAnswer] = useState<Answer<T> | null>(null);
  useEffect(() => {
    if (query === null) return undefined;
    let current = true;
    api<T>(query).then(
      (data) => current && setAnswer({ query, data, failure: null }),
      (failure: unknown) => current && setAnswer({ query, data: null, failure }),
    );
    return () => {
      current = false;
    };
  }, [query]);
  return answer?.query === query ? answer : null;
}
