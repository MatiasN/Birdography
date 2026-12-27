import { plural } from "@/api";

/** How many species reported in an area the species list lacks, or that the list was never loaded. */
export function Unlisted({ species, unlisted }: { species: number; unlisted: number }) {
  if (unlisted === 0) return null;
  return (
    <p className="text-sm text-muted-foreground">
      {species === 0 ? (
        <>
          {plural(unlisted, "species", "species")} reported here, but the species list isn&apos;t loaded on this server
          yet. Whoever runs it can load it with <code>import-species</code>.
        </>
      ) : (
        `${unlisted} more reported here ${unlisted === 1 ? "isn't" : "aren't"} in the species list.`
      )}
    </p>
  );
}

/** The credit the data's licence asks for. */
export const GbifCredit = () => (
  <>
    Data: eBird Observation Dataset, Cornell Lab of Ornithology, via{" "}
    <a href="https://doi.org/10.15468/aomfnb" target="_blank" rel="noreferrer" className="underline underline-offset-2">
      GBIF
    </a>
    , CC BY 4.0.
  </>
);
