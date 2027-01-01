import { MapPinIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { spotLabel, type UploadSpot } from "@/hooks/useUploads";
import { cn } from "cn";

type Props = {
  spot: UploadSpot | null;
  /** What the spot is for, as screen readers hear it: "a.jpg". */
  of: string;
  /** What the button says while there is no spot. */
  empty: string;
  onChoose: () => void;
  onRemove: () => void;
  small?: boolean;
};

/** Where photos to upload were taken: a button that opens the map, and once chosen the place, which can be taken off. */
export default function SpotButton({ spot, of, empty, onChoose, onRemove, small }: Props) {
  const size = small ? "h-6 px-2 text-xs" : "h-8";
  return (
    <span
      className={cn("inline-flex max-w-full items-center", spot && "rounded-full border bg-background pr-0.5")}
      data-testid="spot"
    >
      <Button
        variant={spot || small ? "ghost" : "outline"}
        size={small ? "sm" : "default"}
        className={cn("min-w-0 shrink", size, spot && "rounded-full font-normal text-accent-foreground")}
        aria-label={spot ? `Change the place of ${of}: ${spotLabel(spot)}` : `Choose a place for ${of}`}
        onClick={onChoose}
      >
        <MapPinIcon />
        <span className="truncate">{spot ? spotLabel(spot) : empty}</span>
      </Button>
      {spot && (
        <Button
          variant="ghost"
          size="icon-sm"
          className={cn("shrink-0 rounded-full", small ? "size-5" : "size-6")}
          aria-label={`Remove the place of ${of}`}
          onClick={onRemove}
        >
          <XIcon />
        </Button>
      )}
    </span>
  );
}
