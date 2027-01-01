import { StarIcon } from "lucide-react";
import { cn } from "cn";
import type { Photo, Species } from "@/api";
import { Button } from "@/components/ui/button";
import { useSpeciesNames } from "@/hooks/useSpeciesNames";

type Props = {
  photo: Photo;
  species: Species;
  saving: boolean;
  onClick: () => void;
  className?: string;
};

/** Makes the photo the picture of one of its species; filled when it is, and then it goes back to the newest one (plan 0021). */
export default function StarButton({ photo, species, saving, onClick, className }: Props) {
  const { name } = useSpeciesNames();
  const label = `Use as the picture of ${name(species)}`;
  const chosen = photo.favourite_of.includes(species.id);
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label={label}
      title={label}
      aria-pressed={chosen}
      disabled={saving}
      onClick={onClick}
      className={className}
    >
      <StarIcon className={cn(chosen && "fill-current text-primary")} />
    </Button>
  );
}
