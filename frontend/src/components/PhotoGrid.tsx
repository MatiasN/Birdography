import { useCallback, useEffect, useRef } from "react";
import { cn } from "cn";
import PhotoTile from "@/components/PhotoTile";
import TileStar from "@/components/TileStar";
import { Button } from "@/components/ui/button";
import type { Species } from "@/api";
import type { PhotoList } from "@/hooks/usePhotoList";

type Props = {
  list: PhotoList;
  /** The species all of them show, on its own page: each gets a star, to be its picture. */
  species?: Species;
};

/** The photos of a list as tiles, loading the next page when the end scrolls into view. */
export default function PhotoGrid({ list, species }: Props) {
  const { photos, selected, open, more, loadingMore, loadMore, replace } = list;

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
            star={species && <TileStar photo={photo} species={species} onChange={replace} />}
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
