import { lazy, Suspense } from "react";
import { photoTitle, type Photo } from "@/api";
import ResponsivePanel from "@/components/ResponsivePanel";
import type { PhotoList } from "@/hooks/usePhotoList";
import { useSpeciesNames } from "@/hooks/useSpeciesNames";

// Loaded when a photo is first opened: its position map brings Leaflet, which a grid itself doesn't need.
const PhotoDetail = lazy(() => import("@/components/PhotoDetail"));

type Props = {
  list: PhotoList;
  /** After a change to the open photo, besides showing it in the list. */
  onChange?: (photo: Photo) => void;
};

/** The open photo's details beside the grid (or over it on phones); nothing while no photo is open. */
export default function PhotoPanel({ list, onChange }: Props) {
  const { language } = useSpeciesNames();
  const { selected, close, replace } = list;
  if (!selected) return null;
  return (
    <ResponsivePanel title={photoTitle(selected, language)} onClose={close}>
      <Suspense fallback={<p className="p-4 text-sm text-muted-foreground">Loading…</p>}>
        <PhotoDetail
          photo={selected}
          onChange={(fresh) => {
            replace(fresh);
            onChange?.(fresh);
          }}
        />
      </Suspense>
    </ResponsivePanel>
  );
}
