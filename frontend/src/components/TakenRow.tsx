import { useState } from "react";
import ByHandRow, { type FormProps } from "@/components/ByHandRow";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { offsetLabel, takenText, type Photo } from "@/api";
import { isoDay } from "@/lib/filters";
import { onEscape } from "@/lib/keys";

type Taken = { taken_at_local: string | null; taken_time_known?: boolean };

/** Outside the component, so it runs once, when the field appears. */
const focus = (input: HTMLInputElement | null) => input?.focus();

/** The day, and the time if it is known. The browser says what is wrong with them, such as a day still to come. */
function DateForm({ photo, saving, onSave, onCancel }: FormProps<Taken>) {
  const [day, setDay] = useState(photo.taken_at_local?.slice(0, 10) ?? "");
  const [time, setTime] = useState((photo.taken_time_known && photo.taken_at_local?.slice(11, 16)) || "");
  const [today] = useState(() => isoDay(new Date()));
  const leave = onEscape(onCancel);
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

/** When the photo was taken; one whose file doesn't say can be given a date. */
export default function TakenRow({ photo, onChange }: { photo: Photo; onChange: (photo: Photo) => void }) {
  return (
    <ByHandRow<Taken>
      label="Taken"
      what="date"
      photo={photo}
      onChange={onChange}
      missing={photo.taken_at_local === null}
      byHand={photo.taken_at_manual}
      nothing={{ taken_at_local: null }}
      Form={DateForm}
    >
      {takenText(photo) ?? "No date"}
      {photo.taken_offset_minutes !== null && photo.taken_time_known && (
        <span className="text-muted-foreground"> ({offsetLabel(photo.taken_offset_minutes)})</span>
      )}
    </ByHandRow>
  );
}
