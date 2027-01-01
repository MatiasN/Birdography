import { GlobeIcon } from "lucide-react";
import { useEffect, useState } from "react";
import Choice from "@/components/Choice";
import { FilterMenu } from "@/components/FilterBar";
import SearchBox from "@/components/SearchBox";
import { regionName, type Region } from "@/api";
import { useAnswer } from "@/hooks/useAnswer";
import { CONTINENTS } from "@/lib/checklist";
import { matchesText } from "@/lib/text";

/** After the last keystroke, so a word typed at once is one request. */
const PAUSE_MS = 250;
const MIN_LETTERS = 2;

/** The continents, and the countries and regions a search finds. */
function Areas({ region, onPick }: { region: string | null; onPick: (region: string) => void }) {
  const [search, setSearch] = useState("");
  const [asked, setAsked] = useState("");
  const text = search.trim();
  useEffect(() => {
    const ask = setTimeout(() => setAsked(text), PAUSE_MS);
    return () => clearTimeout(ask);
  }, [text]);
  const answer = useAnswer<Region[]>(
    asked === text && text.length >= MIN_LETTERS ? `/checklists?q=${encodeURIComponent(text)}` : null,
  );
  const areas = [
    ...CONTINENTS.filter((name) => matchesText(text, name)).map((name) => ({ code: name, name, inside: "" })),
    ...(answer?.data ?? []).map(({ code, name, country_code, country, continent }) => ({
      code,
      name,
      inside: code === country_code ? continent : country,
    })),
  ];

  return (
    <div className="space-y-1 p-1">
      <SearchBox label="Search for a region" placeholder="Country or region" value={search} onChange={setSearch} />
      <div className="max-h-72 overflow-y-auto">
        {areas.map(({ code, name, inside }) => (
          <Choice key={code} selected={region === code} onClick={() => onPick(code)}>
            <span>{name}</span>
            <span className="text-xs text-muted-foreground">{inside}</span>
          </Choice>
        ))}
      </div>
      {answer && areas.length === 0 && (
        <p className="px-2 py-1.5 text-muted-foreground">
          {answer.data ? "No country or region with this name" : "Could not search the regions"}
        </p>
      )}
    </div>
  );
}

type Props = {
  /** A continent's name or a country's or region's code; null for everywhere. */
  region: string | null;
  /** That country or region, once its name is known. */
  known: Region | null;
  onPick: (region: string | null) => void;
};

/** Where the Species tab looks: everywhere, or a continent, a country or a region of one. */
export default function RegionPicker({ region, known, onPick }: Props) {
  return (
    <FilterMenu
      icon={GlobeIcon}
      name="Region"
      label={known ? regionName(known) : (region ?? "Everywhere")}
      active={region !== null}
      onClear={() => onPick(null)}
    >
      {(close) => (
        <Areas
          region={region}
          onPick={(picked) => {
            onPick(picked);
            close();
          }}
        />
      )}
    </FilterMenu>
  );
}
