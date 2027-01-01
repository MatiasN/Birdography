import { useCallback, useEffect, useRef } from "react";
import { cn } from "cn";
import PhotoTile from "@/components/PhotoTile";
import { Button } from "@/components/ui/button";
import type { PhotoList } from "@/hooks/usePhotoList";

type Props = {
  list: PhotoList;
  /** The species all of them show, on its own page: its favourite gets a mark. */
  speciesId?: number;
};

/** The photos of a list as tiles, loading the next page when the end scrolls into view. */
export default function PhotoGrid({ list, speciesId }: Props) {
  const { photos, selected, open, more, loadingMore, loadMore } = list;

  // Load the next page when the "Load more" button scrolls into view; the button also works on its own.
  const loadMoreNow = useRef(loadMore);
  useEffect(() => {
    loadMoreNow.current = loadMore;
  });
  const sentinel = useCallback((button: HTMLButtonElement | null) => {
    if (!button || typeof IntersectionObserver === "undefined") return undefined;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) loadMoreNow.current();
    });
    observer.observe(button);
    return () => observer.disconnect();
  }, []);

  return (
    <>
      <div
        className={cn(
          "grid grid-cols-2 gap-3 sm:grid-cols-3",
          selected ? "lg:grid-cols-3 xl:grid-cols-4" : "lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6",
        )}
      >
        {photos.map((photo) => (
          <PhotoTile
            key={photo.id}
            photo={photo}
            selected={photo.id === selected?.id}
            favourite={speciesId !== undefined && photo.favourite_of.includes(speciesId)}
            onOpen={() => open(photo.id)}
          />
        ))}
      </div>

      {more && (
        <div className="flex justify-center">
          <Button ref={sentinel} variant="outline" disabled={loadingMore} onClick={loadMore}>
            {loadingMore ? "Loading…" : "Load more"}
          </Button>
        </div>
      )}
    </>
  );
}
