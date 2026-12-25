import { useCallback, useEffect, useState } from "react";
import { api, type Photo } from "@/api";
import { usePhotoParam } from "@/hooks/usePhotoParam";

/** Photos per request: a multiple of every column count the grid uses (2 to 6). */
export const PAGE = 60;

/** What the list request gave for one `query`; a newer query makes it stale until its own answer. */
type Result = { query: string; photos: Photo[]; more: boolean; error: string | null };

const pagePath = (query: string, offset: number) =>
  `/photos${query === "" ? "?" : `${query}&`}limit=${PAGE}&offset=${offset}`;

/**
 * The photos matching the API's query parameters ("?species_id=4", "" for all; see `apiQuery`), a page at a time, and the one that is open (`?photo=`): what a page needs to show
 * them with `PhotoGrid` and `PhotoPanel`. While the photos for a new query load, the previous ones stay.
 */
export function usePhotoList(query: string) {
  const [result, setResult] = useState<Result | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [fetched, setFetched] = useState<Photo | null>(null);
  const { photoId, open, close } = usePhotoParam();

  const photos = result?.photos ?? [];
  const loaded = result?.query === query;
  const error = loaded ? result.error : null;
  const more = loaded && result.more;

  useEffect(() => {
    let current = true;
    api<Photo[]>(pagePath(query, 0)).then(
      (list) => current && setResult({ query, photos: list, more: list.length === PAGE, error: null }),
      () => current && setResult({ query, photos: [], more: false, error: "Could not load the photos" }),
    );
    return () => {
      current = false;
    };
  }, [query]);

  const loadMore = useCallback(() => {
    if (!more || loadingMore) return;
    setLoadingMore(true);
    api<Photo[]>(pagePath(query, photos.length))
      .then(
        (list) =>
          setResult((shown) =>
            shown?.query !== query
              ? shown // the query changed meanwhile
              : {
                  ...shown,
                  photos: [...shown.photos, ...list.filter((p) => !shown.photos.some((s) => s.id === p.id))],
                  more: list.length === PAGE,
                },
          ),
        () =>
          setResult((shown) => (shown?.query === query ? { ...shown, error: "Could not load more photos" } : shown)),
      )
      .finally(() => setLoadingMore(false));
  }, [more, loadingMore, query, photos.length]);

  /** Show a photo as it is now, after a change to it. */
  const replace = useCallback((fresh: Photo) => {
    setResult((shown) => shown && { ...shown, photos: shown.photos.map((p) => (p.id === fresh.id ? fresh : p)) });
    setFetched((photo) => (photo?.id === fresh.id ? fresh : photo));
  }, []);

  // The open photo comes from the URL (?photo=). One that isn't in the loaded page (an older photo, a link) is
  // fetched on its own; one that doesn't exist is dropped from the URL.
  const listed = photos.find((p) => p.id === photoId);
  useEffect(() => {
    if (photoId !== null && loaded && !listed) api<Photo>(`/photos/${photoId}`).then(setFetched, close);
  }, [photoId, loaded, listed, close]);
  const selected = listed ?? (fetched?.id === photoId ? fetched : null);

  return { photos, loaded, error, more, loadingMore, loadMore, replace, selected, open, close };
}

export type PhotoList = ReturnType<typeof usePhotoList>;
