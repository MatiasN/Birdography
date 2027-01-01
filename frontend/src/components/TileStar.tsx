import { toggleFavourite, type Photo, type Species } from "@/api";
import StarButton from "@/components/StarButton";
import { useSave } from "@/hooks/useSave";

type Props = {
  photo: Photo;
  species: Species;
  onChange: (photo: Photo) => void;
};

/** The star in the corner of a photo's tile. What goes wrong is said there too: the page's top may be out of sight. */
export default function TileStar({ photo, species, onChange }: Props) {
  const { saving, error, run } = useSave();
  return (
    <>
      <StarButton
        photo={photo}
        species={species}
        saving={saving}
        onClick={() =>
          void run(async () => onChange(await toggleFavourite(photo, species)), "Could not save the favourite")
        }
        className="absolute top-1.5 right-1.5 size-8 bg-background/80 shadow-xs hover:bg-background"
      />
      {error && (
        <p
          role="alert"
          className="absolute inset-x-1.5 top-11 rounded-md bg-background/90 px-2 py-1 text-xs text-destructive shadow-xs"
        >
          {error}
        </p>
      )}
    </>
  );
}
