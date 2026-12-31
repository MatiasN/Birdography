import { Link } from "react-router-dom";
import ErrorAlert from "@/components/ErrorAlert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAnswer } from "@/hooks/useAnswer";
import type { Stats as Totals } from "@/api";

/** Each total, and the list it counts. */
const TOTALS: { key: keyof Totals; label: string; to: string }[] = [
  { key: "species", label: "Species", to: "/species" },
  { key: "photos", label: "Photos", to: "/catalogue" },
  { key: "places", label: "Places", to: "/catalogue?view=places" },
];

/** What the user's photos add up to, on the profile page (plan 0018); nothing for an account without photos. */
export default function Stats() {
  const answer = useAnswer<Totals>("/stats");
  if (answer && !answer.data) return <ErrorAlert message="Could not load your stats" />;
  if (answer?.data?.photos === 0) return null;
  return (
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
  );
}
