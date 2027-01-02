import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import Bars from "@/components/Bars";
import ErrorAlert from "@/components/ErrorAlert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAnswer } from "@/hooks/useAnswer";
import { catalogueLink } from "@/lib/filters";
import { placeName, regionName, type Stats as Answer } from "@/api";

/** Each total, and the list it counts. */
const TOTALS: { key: "species" | "photos" | "places"; label: string; to: string }[] = [
  { key: "species", label: "Species", to: "/species" },
  { key: "photos", label: "Photos", to: "/catalogue" },
  { key: "places", label: "Places", to: "/catalogue?view=places" },
];

const photosText = (count: number) => `${count.toLocaleString()} ${count === 1 ? "photo" : "photos"}`;

const speciesText = (count: number) => `${count.toLocaleString()} species`;

/** How many families are shown before asking for the rest. */
const FIRST_FAMILIES = 10;

function StatCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>{title}</h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">{children}</CardContent>
    </Card>
  );
}

/** What the years leave out, so that their numbers can be added up to the totals. */
function undatedText({ photos, species }: Answer["undated"]) {
  const without = `${photosText(photos)} without a date`;
  return species === 0
    ? `Not in any year: ${without}.`
    : `Not in any year: ${without}, and ${speciesText(species)} with no dated photo.`;
}

/** Each year's photos and new species, and how many species there were by its end. */
function YearsCard({ years, undated }: Pick<Answer, "years" | "undated">) {
  const rows = years.map(({ year, photos, new_species: fresh }, i) => {
    const inAll = years.slice(i).reduce((sum, older) => sum + older.new_species, 0);
    return {
      label: String(year),
      value: fresh,
      text: `${fresh.toLocaleString()} new species · ${inAll.toLocaleString()} in all · ${photosText(photos)}`,
      to: catalogueLink({ from: `${year}-01-01`, to: `${year}-12-31` }),
    };
  });
  return (
    <StatCard title="Year by year">
      <Bars rows={rows} />
      {undated.photos > 0 && <p className="text-sm text-muted-foreground">{undatedText(undated)}</p>}
    </StatCard>
  );
}

/** The families with most species first, the first few until the rest are asked for. */
function FamiliesCard({ families }: Pick<Answer, "families">) {
  const [all, setAll] = useState(false);
  const rows = families.map(({ family, photos, species }) => ({
    label: family ?? "No family",
    value: species,
    text: `${speciesText(species)} · ${photosText(photos)}`,
  }));
  return (
    <StatCard title="Families">
      <Bars rows={all ? rows : rows.slice(0, FIRST_FAMILIES)} />
      {rows.length > FIRST_FAMILIES && (
        <Button variant="outline" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? "Show fewer" : `Show all ${rows.length}`}
        </Button>
      )}
    </StatCard>
  );
}

function TopPlacesCard({ places }: { places: Answer["top_places"] }) {
  const rows = places.map(({ location, photos, species }) => ({
    label: placeName(location),
    value: photos,
    text: [location.region && regionName(location.region), photosText(photos), speciesText(species)]
      .filter(Boolean)
      .join(" · "),
    to: `/catalogue/places/${location.id}`,
  }));
  return (
    <StatCard title="Most photographed places">
      <Bars rows={rows} />
    </StatCard>
  );
}

/** What the user's photos add up to, on the profile page (plan 0018); nothing for an account without photos. */
export default function Stats() {
  const answer = useAnswer<Answer>("/stats");
  if (answer && !answer.data) return <ErrorAlert message="Could not load your stats" />;
  if (answer?.data?.photos === 0) return null;
  return (
    <>
      <Card aria-busy={!answer}>
        <CardHeader>
          <CardTitle>
            <h2>Totals</h2>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="-mx-2 grid grid-cols-3 gap-2">
            {TOTALS.map(({ key, label, to }) => (
              <li key={key}>
                <Link
                  to={to}
                  className="flex flex-col rounded-lg p-2 outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <span className="text-2xl font-semibold tracking-tight tabular-nums">
                    {answer?.data ? answer.data[key].toLocaleString() : "…"}
                  </span>{" "}
                  <span className="text-muted-foreground">{label}</span>
                </Link>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
      {answer?.data && (
        <>
          <YearsCard years={answer.data.years} undated={answer.data.undated} />
          {answer.data.families.length > 0 && <FamiliesCard families={answer.data.families} />}
          {answer.data.top_places.length > 0 && <TopPlacesCard places={answer.data.top_places} />}
        </>
      )}
    </>
  );
}
