import { useState } from "react";
import ByHandRow, { type FormProps } from "@/components/ByHandRow";
import Choice from "@/components/Choice";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cameraName, type Camera, type Photo } from "@/api";
import { useAnswer } from "@/hooks/useAnswer";
import { onEscape } from "@/lib/keys";

type Named = { camera_make: string | null; camera_model: string | null };

/** Outside the components, so it runs once, when the element appears. */
const focus = (element: HTMLElement | null) => element?.focus();

/** The cameras the user has, the most used first: one tap is enough. */
function KnownCameras(props: FormProps<Named> & { cameras: Camera[]; onOther: () => void }) {
  const { photo, cameras, saving, onSave, onCancel, onOther } = props;
  const leave = onEscape(onCancel);
  return (
    <div className="w-full space-y-2">
      <ul aria-label="Your cameras" className="max-h-60 overflow-y-auto rounded-lg border p-1">
        {cameras.map(({ make, model, photos }, index) => (
          <li key={`${make}|${model}`}>
            <Choice
              selected={photo.camera_make === make && photo.camera_model === model}
              ref={index === 0 ? focus : undefined}
              disabled={saving}
              onClick={() => onSave({ camera_make: make, camera_model: model })}
              onKeyDown={leave}
            >
              <span>{cameraName(make, model)}</span>
              <span className="text-xs text-muted-foreground tabular-nums">{photos}</span>
            </Choice>
          </li>
        ))}
      </ul>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" disabled={saving} onClick={onOther} onKeyDown={leave}>
          Another camera
        </Button>
        <Button variant="ghost" size="sm" disabled={saving} onClick={onCancel} onKeyDown={leave}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

/** A camera of which the user has no photos yet, by its brand, its model or both. */
function OtherCamera({ photo, saving, onSave, onCancel }: FormProps<Named>) {
  const [make, setMake] = useState(photo.camera_make ?? "");
  const [model, setModel] = useState(photo.camera_model ?? "");
  const leave = onEscape(onCancel);
  return (
    <form
      className="w-full space-y-2"
      onSubmit={(event) => {
        event.preventDefault();
        onSave({ camera_make: make.trim() || null, camera_model: model.trim() || null });
      }}
    >
      <Input
        aria-label="Brand"
        placeholder="Brand"
        ref={focus}
        autoComplete="off"
        maxLength={100}
        value={make}
        onChange={(event) => setMake(event.target.value)}
        onKeyDown={leave}
      />
      <Input
        aria-label="Model"
        placeholder="Model"
        autoComplete="off"
        maxLength={200}
        value={model}
        onChange={(event) => setModel(event.target.value)}
        onKeyDown={leave}
      />
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={saving || (make + model).trim() === ""}>
          Save
        </Button>
        <Button type="button" variant="outline" size="sm" disabled={saving} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function CameraForm(form: FormProps<Named>) {
  const cameras = useAnswer<Camera[]>("/photos/cameras");
  const [other, setOther] = useState(false);
  if (!cameras) return <span className="text-muted-foreground">Loading…</span>;
  // Without any, or when they can't be loaded, there is still the form.
  const known = cameras.data ?? [];
  if (other || known.length === 0) return <OtherCamera {...form} />;
  return <KnownCameras {...form} cameras={known} onOther={() => setOther(true)} />;
}

/** The camera; a photo whose file doesn't name one can be given it. */
export default function CameraRow({ photo, onChange }: { photo: Photo; onChange: (photo: Photo) => void }) {
  return (
    <ByHandRow<Named>
      label="Camera"
      what="camera"
      photo={photo}
      onChange={onChange}
      missing={photo.camera === null}
      byHand={photo.camera_manual}
      nothing={{ camera_make: null, camera_model: null }}
      Form={CameraForm}
    >
      {photo.camera ?? "Unknown"}
    </ByHandRow>
  );
}
