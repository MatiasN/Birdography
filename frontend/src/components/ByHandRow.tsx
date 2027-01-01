import { PencilIcon } from "lucide-react";
import { useState, type ComponentType, type ReactNode } from "react";
import DetailRow from "@/components/DetailRow";
import ErrorAlert from "@/components/ErrorAlert";
import { Button } from "@/components/ui/button";
import { api, json, type Photo } from "@/api";
import { useSave } from "@/hooks/useSave";

/** What the form that fills it in gets. */
export type FormProps<Change> = {
  photo: Photo;
  saving: boolean;
  onSave: (change: Change) => void;
  onCancel: () => void;
};

type Props<Change> = {
  label: string;
  /** What it is, for the buttons: "Add date", "Remove the date". */
  what: string;
  photo: Photo;
  onChange: (photo: Photo) => void;
  /** The photo has none. */
  missing: boolean;
  /** The user gave it, not the file. */
  byHand: boolean;
  /** What to send so that it is as the file says again. */
  nothing: Change;
  Form: ComponentType<FormProps<Change>>;
  children: ReactNode;
};

/** Outside the component, so it runs once, when the button appears. */
const focus = (element: HTMLElement | null) => element?.focus();

/** A detail of a photo that can be added when its file doesn't have it, and then changed or removed (plan 0023). */
export default function ByHandRow<Change extends object>(props: Props<Change>) {
  const { label, what, photo, onChange, missing, byHand, nothing, Form, children } = props;
  const [editing, setEditing] = useState<boolean | null>(null); // null until it is first changed
  const { saving, error, run } = useSave();
  const save = (change: Change) =>
    void run(async () => {
      onChange(await api<Photo>(`/photos/${photo.id}`, json("PATCH", change)));
      setEditing(false);
    }, `Could not save the ${what}`);
  // Back from the form, the button that opened it has the focus again.
  const opener = { ref: editing === false ? focus : undefined, onClick: () => setEditing(true), disabled: saving };

  return (
    <DetailRow label={label}>
      {editing ? (
        <Form photo={photo} saving={saving} onSave={save} onCancel={() => setEditing(false)} />
      ) : (
        <>
          <span>
            {children}
            {byHand && <span className="text-muted-foreground"> · set by you</span>}
          </span>
          {missing && (
            <Button variant="outline" size="sm" {...opener}>
              Add {what}
            </Button>
          )}
          {byHand && (
            <span className="flex">
              <Button variant="ghost" size="icon-sm" aria-label={`Change the ${what}`} {...opener}>
                <PencilIcon />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                aria-label={`Remove the ${what}`}
                disabled={saving}
                onClick={() => save(nothing)}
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
