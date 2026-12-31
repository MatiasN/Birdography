import { useState } from "react";
import ErrorAlert from "@/components/ErrorAlert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api, json, type Place } from "@/api";
import { useSave } from "@/hooks/useSave";

type Props = { place: Place; onSaved: (place: Place) => void; onCancel: () => void };

/** Outside the component, so it runs once, when the field appears. */
const focus = (input: HTMLInputElement | null) => input?.focus();

/** Gives a place a name, or another one: Enter or *Save* saves it, Escape or *Cancel* leaves it as it was. */
export default function PlaceNameForm({ place, onSaved, onCancel }: Props) {
  const [draft, setDraft] = useState(place.name ?? "");
  const { saving, error, run } = useSave();
  return (
    <form
      className="w-full space-y-2"
      onSubmit={(event) => {
        event.preventDefault();
        void run(
          async () => onSaved(await api<Place>(`/locations/${place.id}`, json("PATCH", { name: draft }))),
          "Could not save the name",
        );
      }}
    >
      <div className="flex max-w-lg flex-wrap gap-2">
        <Input
          aria-label="Name of the place"
          ref={focus}
          autoComplete="off"
          enterKeyHint="done"
          maxLength={200}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => event.key === "Escape" && onCancel()}
          className="w-auto min-w-44 flex-1"
        />
        {/* Together, so on a phone both go under the field. */}
        <div className="flex gap-2">
          <Button type="submit" disabled={saving || draft.trim() === ""}>
            Save
          </Button>
          <Button type="button" variant="outline" disabled={saving} onClick={onCancel}>
            Cancel
          </Button>
        </div>
      </div>
      <ErrorAlert message={error} />
    </form>
  );
}
