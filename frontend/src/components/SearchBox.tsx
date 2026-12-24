import { SearchIcon } from "lucide-react";
import { Input } from "@/components/ui/input";

type Props = { label: string; placeholder: string; value: string; onChange: (value: string) => void };

/** A search over what a page already shows, narrowing it as the user types. */
export default function SearchBox({ label, placeholder, value, onChange }: Props) {
  return (
    <div className="relative md:w-80">
      <SearchIcon
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />
      <Input
        type="search"
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="pl-9"
      />
    </div>
  );
}
