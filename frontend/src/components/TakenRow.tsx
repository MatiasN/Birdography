import { PencilIcon } from "lucide-react";
import { useState, type KeyboardEvent } from "react";
import DetailRow from "@/components/DetailRow";
import ErrorAlert from "@/components/ErrorAlert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api, json, offsetLabel, takenText, type Photo } from "@/api";
import { useSave } from "@/hooks/useSave";
import { isoDay } from "@/lib/filters";

type Taken = { taken_at_local: string | null; taken_time_known?: boolean };
type Props = { photo: Photo; onChange: (photo: Photo) => void };

/** Outside the components, so it runs once, when the element appears. */
const focus = (element: HTMLElement | null) => element?.focus();

type FormProps = { photo: Photo; saving: boolean; onSave: (taken: Taken) => void; onCancel: () => void };

/** The day, and the time if it is known. The browser says what is wrong with them, such as a day still to come. */
function DateForm({ photo, saving, onSave, onCancel }: FormProps) {
  const [day, setDay] = useState(photo.taken_at_local?.slice(0, 10) ?? "");
  const [time, setTime] = useState((photo.taken_time_known && photo.taken_at_local?.slice(11, 16)) || "");
  const [today] = useState(() => isoDay(new Date()));
  const leave = (event: KeyboardEvent) => {
    if (event.key !== "Escape") return;
    event.preventDefault(); // so the panel around it stays open
    onCancel();
  };
  return (
    <form
      className="w-full space-y-2"
      onSubmit={(event) => {
        event.preventDefault();
        onSave({ taken_at_local: `${day}T${time || "12:00"}:00`, taken_time_known: time !== "" });
      }}
    >
      <div className="flex flex-wrap gap-2">
        <Input
          type="date"
          aria-label="Date"
          ref={focus}
          required
          min="1800-01-01"
          max={today}
          value={day}
          onChange={(event) => setDay(event.target.value)}
          onKeyDown={leave}
          className="w-auto"
        />
        <Input
          type="time"
          aria-label="Time, if you know it"
          value={time}
          onChange={(event) => setTime(event.target.value)}
          onKeyDown={leave}
          className="w-auto"
        />
      </div>
      <p className="text-xs text-muted-foreground">As on the clock where it was taken. The time can stay empty.</p>
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={saving || day === ""}>
          Save
        </Button>
        <Button type="button" variant="outline" size="sm" disabled={saving} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/** When the photo was taken. One whose file doesn't say can be given a date, and have it changed or removed (plan 0023). */
export default function TakenRow({ photo, onChange }: Props) {
  const [editing, setEditing] = useState<boolean | null>(null); // null until it is first changed
  const { saving, error, run } = useSave();
  const save = (taken: Taken) =>
    void run(async () => {
      onChange(await api<Photo>(`/photos/${photo.id}`, json("PATCH", taken)));
      setEditing(false);
    }, "Could not save the date");
  // Back from the form, the button that opened it has the focus again.
  const opener = { ref: editing === false ? focus : undefined, onClick: () => setEditing(true), disabled: saving };

  return (
    <DetailRow label="Taken">
      {editing ? (
        <DateForm photo={photo} saving={saving} onSave={save} onCancel={() => setEditing(false)} />
      ) : (
        <>
          <span>
            {takenText(photo) ?? "No date"}
            {photo.taken_offset_minutes !== null && photo.taken_time_known && (
              <span className="text-muted-foreground"> ({offsetLabel(photo.taken_offset_minutes)})</span>
            )}
            {photo.taken_at_manual && <span className="text-muted-foreground"> · set by you</span>}
          </span>
          {photo.taken_at_local === null && (
            <Button variant="outline" size="sm" {...opener}>
              Add date
            </Button>
          )}
          {photo.taken_at_manual && (
            <span className="flex">
              <Button variant="ghost" size="icon-sm" aria-label="Change the date" {...opener}>
                <PencilIcon />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                aria-label="Remove the date"
                disabled={saving}
                onClick={() => save({ taken_at_local: null })}
              >
                Remove
              </Button>
            </span>
          )}
        </>
      )}
      <ErrorAlert message={error} />
    </DetailRow>
  );
}
