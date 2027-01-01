import {
  CheckIcon,
  CircleAlertIcon,
  FileImageIcon,
  ImageUpIcon,
  MapPinIcon,
  PlusIcon,
  RotateCwIcon,
  Trash2Icon,
  TriangleAlertIcon,
  UnlinkIcon,
} from "lucide-react";
import { useRef, useState, type DragEvent } from "react";
import { Link } from "react-router-dom";
import Chip from "@/components/Chip";
import SpeciesPicker from "@/components/SpeciesPicker";
import SpotButton from "@/components/SpotButton";
import SpotPicker from "@/components/SpotPicker";
import { Button } from "@/components/ui/button";
import { useBackToClose } from "@/hooks/useBackToClose";
import {
  confirmable,
  needsChoice,
  placeable,
  spotLabel,
  unfinished,
  useUploads,
  type UploadItem,
} from "@/hooks/useUploads";
import { fileSize, IMAGE_EXTENSIONS, plural } from "@/api";
import { useSpeciesNames } from "@/hooks/useSpeciesNames";
import { cn } from "cn";

const ACCEPT = IMAGE_EXTENSIONS.map((ext) => `.${ext}`).join(",");
const CHECKBOX =
  "size-5 cursor-pointer rounded accent-primary outline-none focus-visible:ring-3 focus-visible:ring-ring/50";
const LIST = "divide-y rounded-xl border bg-card px-4 text-card-foreground";

/** Opens the map to choose where these photos were taken. */
type Place = (keys: number[]) => void;

/** The photo's details in the catalogue: an uploaded file, or the copy a duplicate matched. */
function OpenLink({ id }: { id: number | undefined }) {
  return (
    <Button asChild variant="link" size="sm" className="h-auto px-0">
      <Link to={`/catalogue?photo=${id}`}>Open</Link>
    </Button>
  );
}

/** What a photo still to confirm offers: sending it as the row shows it, or leaving it out. */
function DraftActions({ item }: { item: UploadItem }) {
  const { confirm, remove } = useUploads();
  return (
    <span className="flex items-center justify-end gap-2">
      {item.pairCheck === "checking" && <span className="text-muted-foreground">Checking…</span>}
      <Button
        variant="ghost"
        size="icon"
        className="text-muted-foreground"
        aria-label={`Remove ${item.file.name}`}
        onClick={() => remove([item.key])}
      >
        <Trash2Icon />
      </Button>
      <Button
        variant="outline"
        aria-label={`Confirm ${item.file.name}`}
        disabled={!confirmable(item)}
        onClick={() => confirm([item.key])}
      >
        <CheckIcon />
        Confirm
      </Button>
    </span>
  );
}

function Status({ item }: { item: UploadItem }) {
  const { retry } = useUploads();
  if (item.status === "draft") return <DraftActions item={item} />;
  if (item.status === "waiting") return <span className="text-muted-foreground">Waiting</span>;
  if (item.status === "uploading") {
    const percent = Math.round(item.progress * 100);
    return (
      <span className="flex w-24 flex-col items-end gap-1">
        <span className="tabular-nums">{percent}%</span>
        <progress
          aria-label={`Uploading ${item.file.name}`}
          value={percent}
          max={100}
          className="h-1.5 w-full appearance-none overflow-hidden rounded-full bg-muted [&::-moz-progress-bar]:bg-primary [&::-webkit-progress-bar]:bg-muted [&::-webkit-progress-value]:bg-primary"
        />
      </span>
    );
  }
  if (item.status === "done") {
    return (
      <span className="flex items-center gap-2">
        <span className="inline-flex items-center gap-1 text-success">
          <CheckIcon className="size-4" aria-hidden="true" />
          Done
        </span>
        <OpenLink id={item.photo?.id} />
      </span>
    );
  }
  return (
    <span className="flex flex-col items-end gap-1 text-right">
      <span className="inline-flex items-center gap-1 text-destructive">
        <CircleAlertIcon className="size-4 shrink-0" aria-hidden="true" />
        {item.problem}
      </span>
      {item.existingId !== null && <OpenLink id={item.existingId} />}
      {item.retryable && (
        <Button variant="outline" size="sm" onClick={() => retry(item.key)}>
          <RotateCwIcon />
          Retry
        </Button>
      )}
    </span>
  );
}

/**
 * What the browser found comparing a pair's files: a notice that holds the pair when they look like two shots,
 * until the user keeps or separates them; a quiet note when it couldn't tell, or after keeping.
 */
function PairNotice({ item, onSeparate }: { item: UploadItem; onSeparate: () => void }) {
  const { keepPair } = useUploads();
  const check = item.pairCheck;
  if (!check || check === "checking" || check.state === "same") return null;
  if (!needsChoice(item) || item.status !== "draft") {
    return (
      <p className="text-xs text-muted-foreground">
        {check.message}
        {item.pairKept && "; kept as a pair, as you chose"}
      </p>
    );
  }
  return (
    <div
      role="alert"
      className="space-y-2 rounded-lg border border-warning/40 bg-warning/10 p-2.5 text-sm text-foreground"
    >
      <p className="flex items-start gap-1.5">
        <TriangleAlertIcon className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
        <span>{check.message}. Keep them as one photo anyway, or separate them?</span>
      </p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={() => keepPair(item.key)}>
          Keep as a pair
        </Button>
        <Button size="sm" variant="outline" onClick={onSeparate}>
          <UnlinkIcon />
          Separate
        </Button>
      </div>
    </div>
  );
}

function Row({ item, onPlace }: { item: UploadItem; onPlace: Place }) {
  const { name } = useSpeciesNames();
  const { select, setSpecies, setSpot, unpair } = useUploads();
  const separate = () => unpair(item.key);
  const [adding, setAdding] = useState(false);
  // Species go with the file; while it is being sent they can't change, and a refused file has no photo to change.
  const editable = item.status === "failed" ? item.retryable : item.status !== "uploading";
  const draft = item.status === "draft";

  return (
    <li className="space-y-2 py-3">
      {/* On a phone a draft's buttons go under its details, which need the width. */}
      <div className={cn("flex gap-3", draft && "flex-wrap sm:flex-nowrap")}>
        {draft && (
          <label className="-m-2 grid shrink-0 cursor-pointer place-items-center self-start p-2 pt-7">
            <input
              type="checkbox"
              className={CHECKBOX}
              aria-label={`Select ${item.file.name}`}
              checked={item.selected}
              onChange={(event) => select([item.key], event.target.checked)}
            />
          </label>
        )}
        {item.preview ? (
          <img src={item.preview} alt="" className="size-14 shrink-0 rounded-md bg-muted object-cover" />
        ) : (
          <span className="grid size-14 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground">
            <FileImageIcon className="size-6" aria-hidden="true" />
          </span>
        )}
        <div className="min-w-0 flex-1 space-y-1.5">
          <p className="truncate text-sm font-medium">
            {item.file.name}
            {item.companion && <span className="text-muted-foreground"> + {item.companion.name}</span>}
          </p>
          <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
            {fileSize(item.file.size)}
            {item.companion && ` + ${fileSize(item.companion.size)}`}
            {item.companion && <span>· RAW+JPEG pair, the JPEG becomes the preview</span>}
            {item.companion && (draft || item.status === "failed") && (
              <Button
                variant="ghost"
                size="sm"
                className="h-5 px-1.5 text-xs"
                aria-label={`Separate ${item.file.name} and ${item.companion.name}`}
                onClick={separate}
              >
                <UnlinkIcon />
                Separate
              </Button>
            )}
          </p>
          {(item.species.length > 0 || editable) && (
            <ul aria-label={`Species of ${item.file.name}`} className="flex flex-wrap items-center gap-1.5">
              {item.species.map((species) => (
                <Chip
                  key={species.id}
                  small
                  label={name(species)}
                  onRemove={
                    editable
                      ? () =>
                          setSpecies(
                            item,
                            item.species.filter((other) => other.id !== species.id),
                          )
                      : undefined
                  }
                />
              ))}
              {editable && !adding && (
                <li>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-6 px-2 text-xs"
                    aria-label={`Add species to ${item.file.name}`}
                    onClick={() => setAdding(true)}
                  >
                    <PlusIcon />
                    Species
                  </Button>
                </li>
              )}
            </ul>
          )}
          {placeable(item) && (
            <SpotButton
              small
              spot={item.spot}
              of={item.file.name}
              empty="Place"
              onChoose={() => onPlace([item.key])}
              onRemove={() => setSpot([item.key], null)}
            />
          )}
          {!placeable(item) && item.spot && (
            <p className="flex items-center gap-1 text-xs text-muted-foreground">
              <MapPinIcon className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{spotLabel(item.spot)}</span>
            </p>
          )}
          {adding && editable && (
            <div className="flex items-start gap-2">
              <SpeciesPicker
                className="flex-1"
                label={`Species for ${item.file.name}`}
                focusOnMount
                exclude={item.species.map((s) => s.id)}
                onPick={(species) => {
                  setAdding(false);
                  setSpecies(item, [...item.species, species]);
                }}
              />
              <Button variant="ghost" size="sm" onClick={() => setAdding(false)}>
                Done
              </Button>
            </div>
          )}
          {item.speciesProblem && <p className="text-xs text-destructive">{item.speciesProblem}</p>}
        </div>
        <div className={cn("shrink-0 pt-0.5 text-sm", draft && "basis-full sm:basis-auto")}>
          <Status item={item} />
        </div>
      </div>
      {/* Full width under the row, so the notice isn't squeezed beside the status on a phone. */}
      <PairNotice item={item} onSeparate={separate} />
    </li>
  );
}

/** The photos still to confirm (plan 0020): nothing of them is sent until the user says so, for one or for several. */
function ToConfirm({ drafts, onPlace }: { drafts: UploadItem[]; onPlace: Place }) {
  const { select, confirm, remove } = useUploads();
  const selected = drafts.filter((item) => item.selected);
  const ready = selected.filter(confirmable).length;
  const held = selected.filter(needsChoice).length;
  const all = selected.length === drafts.length;
  const keys = selected.map((item) => item.key);

  return (
    <section aria-label="To confirm" className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h2 className="text-sm font-medium">
          To confirm <span className="text-muted-foreground tabular-nums">{drafts.length}</span>
        </h2>
        <label className="-my-2 flex cursor-pointer items-center gap-2 py-2 text-sm">
          <input
            type="checkbox"
            className={CHECKBOX}
            checked={all}
            ref={(box) => {
              if (box) box.indeterminate = selected.length > 0 && !all;
            }}
            onChange={() =>
              select(
                drafts.map((item) => item.key),
                !all,
              )
            }
          />
          Select all
        </label>
      </div>
      <ul aria-label="To confirm" className={LIST}>
        {drafts.map((item) => (
          <Row key={item.key} item={item} onPlace={onPlace} />
        ))}
      </ul>
      {selected.length > 0 && (
        // Stays in view while the list scrolls, on a phone right above the tab bar.
        <div className="sticky bottom-[calc(var(--tab-bar-height)+0.5rem)] z-10 flex items-center gap-2 rounded-xl border bg-popover px-4 py-2 text-popover-foreground shadow-md md:bottom-4">
          <p className="min-w-0 flex-1 text-sm">
            {selected.length} selected
            {held > 0 && <span className="block text-xs text-warning">{plural(held, "pair")} to keep or separate</span>}
          </p>
          <Button
            variant="ghost"
            aria-label={`Choose a place for ${plural(selected.length, "photo")}`}
            onClick={() => onPlace(keys)}
          >
            <MapPinIcon />
            <span className="hidden sm:inline">Place</span>
          </Button>
          <Button variant="ghost" aria-label="Remove" onClick={() => remove(keys)}>
            <Trash2Icon className="sm:hidden" />
            <span className="hidden sm:inline">Remove</span>
          </Button>
          <Button disabled={ready === 0} onClick={() => confirm(keys)}>
            <CheckIcon />
            Confirm {ready}
          </Button>
        </div>
      )}
    </section>
  );
}

/**
 * The Upload tab (plan 0008 §7, plan 0020): drop photos or choose them, give them species and a place for the whole batch
 * or one by one, confirm them, and watch each file go. The queue itself lives in UploadsProvider, so it keeps going on other tabs.
 */
export default function Upload() {
  const {
    items,
    batch,
    batchSpot,
    limits,
    add,
    addBatchSpecies,
    removeBatchSpecies,
    setBatchSpot,
    setSpot,
    clearFinished,
  } = useUploads();
  const { name } = useSpeciesNames();
  const [dragging, setDragging] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const map = useBackToClose("spot");
  /** The photos the map is open for; null for the batch. */
  const [placing, setPlacing] = useState<number[] | null>(null);

  const done = items.filter((item) => item.status === "done").length;
  const drafts = items.filter((item) => item.status === "draft");
  const confirmed = items.filter((item) => item.status !== "draft");
  const held = drafts.filter(needsChoice).length;
  const finished = items.some((item) => !unfinished(item));

  /** The places of photos not sent yet, for the map to offer again. */
  const chosen = [batchSpot, ...items.filter((item) => item.status !== "done").map((item) => item.spot)].flatMap(
    (spot) => (spot ? [spot.place] : []),
  );

  function place(keys: number[] | null) {
    setPlacing(keys);
    map.open();
  }

  /** Where the map starts: the spot there already, when the photos share one. */
  function startSpot() {
    if (placing === null) return batchSpot;
    const [first, ...others] = items.filter((item) => placing.includes(item.key));
    return first && others.every((item) => item.spot === first.spot) ? first.spot : null;
  }

  function drop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    add([...event.dataTransfer.files]);
  }

  return (
    <div
      className="flex-1 space-y-5 p-4 md:p-6 xl:p-8"
      onDragOver={(event) => {
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(event) => {
        if (event.currentTarget === event.target) setDragging(false);
      }}
      onDrop={drop}
    >
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="hidden text-2xl font-semibold tracking-tight md:block">Upload</h1>
        {items.length > 0 && (
          <span className="text-sm text-muted-foreground">
            {done} of {items.length} uploaded
          </span>
        )}
        <div className="ml-auto flex gap-2">
          {finished && (
            <Button variant="ghost" onClick={clearFinished}>
              Clear finished
            </Button>
          )}
          {done > 0 && (
            <Button asChild variant="outline">
              <Link to="/catalogue">View in catalogue</Link>
            </Button>
          )}
        </div>
      </div>

      <div
        className={cn(
          "flex flex-col items-center gap-3 rounded-xl border-2 border-dashed px-4 py-10 text-center transition-colors",
          dragging ? "border-primary bg-accent" : "border-border",
        )}
      >
        <span className="grid size-12 place-items-center rounded-full bg-accent text-accent-foreground">
          <ImageUpIcon className="size-6" aria-hidden="true" />
        </span>
        <p className="hidden font-medium md:block">Drop photos here</p>
        <Button onClick={() => picker.current?.click()} aria-label="Choose photos">
          <span className="md:hidden">Choose photos</span>
          <span className="hidden md:inline">Browse files</span>
        </Button>
        <input
          ref={picker}
          type="file"
          multiple
          accept={ACCEPT}
          hidden
          data-testid="file-input"
          onChange={(event) => {
            add([...(event.target.files ?? [])]);
            event.target.value = "";
          }}
        />
        <p className="text-xs text-muted-foreground">
          JPEG, PNG, TIFF, HEIC, WebP and RAW
          {limits && ` · up to ${limits.upload_mb} MB, ${limits.raw_upload_mb} MB for RAW`}. Date, camera and position
          are read from the files. Nothing is uploaded until you confirm it.
        </p>
      </div>

      <section className="space-y-2">
        <h2 className="text-sm font-medium">Species for every photo in this batch</h2>
        {batch.length > 0 && (
          <ul aria-label="Species for every photo in this batch" className="flex flex-wrap gap-2">
            {batch.map((species) => (
              <Chip key={species.id} label={name(species)} onRemove={() => removeBatchSpecies(species.id)} />
            ))}
          </ul>
        )}
        <SpeciesPicker
          className="md:max-w-md"
          label="Add a species for the batch"
          exclude={batch.map((s) => s.id)}
          onPick={addBatchSpecies}
        />
        <p className="text-xs text-muted-foreground">
          Search in English, Portuguese or Latin. They go to every photo still to confirm; change one photo's species in
          the list below. A photo you give none gets those named in its keywords, from Lightroom for example.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-medium">Place for every photo in this batch</h2>
        <SpotButton
          spot={batchSpot}
          of="the batch"
          empty="Choose on the map"
          onChoose={() => place(null)}
          onRemove={() => setBatchSpot(null)}
        />
        <p className="text-xs text-muted-foreground">
          It goes to every photo still to confirm, except those you give another in the list below, and replaces the
          camera's position. Without one, each photo keeps the position the camera saved.
        </p>
      </section>

      {held > 0 && (
        <p className="flex items-center gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-sm">
          <TriangleAlertIcon className="size-4 shrink-0 text-warning" aria-hidden="true" />
          {held === 1 ? "A RAW+JPEG pair looks" : `${held} RAW+JPEG pairs look`} like two different shots. Keep or
          separate {held === 1 ? "it" : "them"} below to confirm {held === 1 ? "it" : "them"}.
        </p>
      )}

      {drafts.length > 0 && <ToConfirm drafts={drafts} onPlace={place} />}

      {confirmed.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-medium">Uploads</h2>
          <ul aria-label="Uploads" className={LIST}>
            {confirmed.map((item) => (
              <Row key={item.key} item={item} onPlace={place} />
            ))}
          </ul>
        </section>
      )}

      {map.isOpen && (
        <SpotPicker
          title={placing === null || placing.length > 1 ? "Where they were taken" : "Where it was taken"}
          start={startSpot()}
          chosen={chosen}
          onClose={map.close}
          onUse={(spot, typed, here) => {
            const newId = Math.min(0, ...chosen.map(({ id }) => id)) - 1;
            const at = here ?? { ...spot, id: newId, name: null, region: null };
            const picked = { ...spot, place: { ...at, name: at.name ?? typed } };
            if (placing === null) setBatchSpot(picked);
            else setSpot(placing, picked);
            map.close();
            return Promise.resolve();
          }}
        />
      )}
    </div>
  );
}
