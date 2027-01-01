import { createContext, useContext } from "react";
import type { Health, Photo, Place, Species } from "@/api";
import type { PairCheck } from "@/lib/exif";

/** Files sent at the same time: enough to keep the line busy with 50 MB RAW files without starving ExifTool. */
export const CONCURRENT_UPLOADS = 2;

/** A draft is only in the browser: nothing is sent until the user confirms it (plan 0020). */
export type UploadStatus = "draft" | "waiting" | "uploading" | "done" | "failed";

/** Where photos were taken, chosen on the map before they are sent. */
export type UploadSpot = {
  lat: number;
  lon: number;
  /**
   * The place it will be in, with the name typed for it, if any. A place these photos are the first of isn't on the
   * server yet: its id is negative.
   */
  place: Place;
};

/** How the page shows a spot: by its place's name, or the coordinates. */
export const spotLabel = ({ lat, lon, place }: UploadSpot) => place.name ?? `${lat.toFixed(4)}, ${lon.toFixed(4)}`;

/** One file in the upload queue (plan 0008 §7). */
export type UploadItem = {
  key: number;
  file: File;
  /** The camera JPEG of a RAW+JPEG pair, sent with the RAW to become its preview. */
  companion: File | null;
  /** An object URL for files the browser can show (JPEG, PNG, WebP…); RAW and HEIC get an icon instead. */
  preview: string | null;
  /** Sent with the upload; changing them afterwards saves them on the photo. */
  species: Species[];
  /** Where the user says it was taken, sent with the upload; null leaves it to the camera's GPS. */
  spot: UploadSpot | null;
  status: UploadStatus;
  /** Ticked, to confirm or remove together with others. Only means something for a draft. */
  selected: boolean;
  /** Share of the file sent, 0 to 1. */
  progress: number;
  photo: Photo | null;
  /**
   * For a pair: whether the JPEG looks like the same shot as the RAW, read in the browser before anything is sent
   * (`lib/exif.ts`). "checking" while the files are read.
   */
  pairCheck: PairCheck | "checking" | null;
  /** The user chose to keep a pair whose files look different as one photo anyway. */
  pairKept: boolean;
  /** Why it failed. */
  problem: string | null;
  /** Already uploaded: the user's own copy, to open. */
  existingId: number | null;
  /** Worth trying again: a lost connection or a server error, not a refusal. */
  retryable: boolean;
  /** A species change on an uploaded photo that didn't save. */
  speciesProblem: string | null;
};

export type Uploads = {
  items: UploadItem[];
  /** Species for every draft, and for files added later. */
  batch: Species[];
  /** The spot for every draft without one of its own, and for files added later. */
  batchSpot: UploadSpot | null;
  /** The server's size limits, once known (from /health). */
  limits: Health["limits"] | null;
  /** Add files as drafts; those over the limits fail at once. */
  add: (files: File[]) => void;
  /** Tick or untick drafts. */
  select: (keys: number[], selected: boolean) => void;
  /** Send these drafts. A pair still being compared, or held for the user's choice, stays a draft. */
  confirm: (keys: number[]) => void;
  /** Take these drafts out of the list. */
  remove: (keys: number[]) => void;
  addBatchSpecies: (species: Species) => void;
  removeBatchSpecies: (id: number) => void;
  /** A file's species; while it is being sent they can't change (the row doesn't offer it). */
  setSpecies: (item: UploadItem, species: Species[]) => void;
  /** Give the batch a spot, or none. Photos given one of their own keep it. */
  setBatchSpot: (spot: UploadSpot | null) => void;
  /** Give these photos a spot of their own, or none; those sent already keep what they have. */
  setSpot: (keys: number[], spot: UploadSpot | null) => void;
  retry: (key: number) => void;
  /** Split a pair that is a draft or failed into two drafts, each a photo of its own. */
  unpair: (key: number) => void;
  /** Keep a pair whose files look like different shots as one photo all the same. */
  keepPair: (key: number) => void;
  /** Drop the files that are done or failed from the list. */
  clearFinished: () => void;
};

/** A pair whose files look like two shots, until the user keeps or separates it. */
export const needsChoice = (item: UploadItem) =>
  item.pairCheck !== null && item.pairCheck !== "checking" && item.pairCheck.state === "different" && !item.pairKept;

/** A draft that can be confirmed: not a pair still being compared, or waiting for the user's choice. */
export const confirmable = (item: UploadItem) =>
  item.status === "draft" && item.pairCheck !== "checking" && !needsChoice(item);

/** Whether its spot can still be chosen here: not sent yet, or refused for something worth trying again. */
export const placeable = (item: UploadItem) => item.status === "draft" || (item.status === "failed" && item.retryable);

/** To confirm, waiting or being sent: what closing the browser tab would lose. */
export const unfinished = (item: UploadItem) =>
  item.status === "draft" || item.status === "waiting" || item.status === "uploading";

export const UploadsContext = createContext<Uploads | null>(null);

/** The upload queue, which lives above the routes so it keeps going on other tabs. */
export function useUploads(): Uploads {
  const uploads = useContext(UploadsContext);
  if (!uploads) throw new Error("useUploads needs an UploadsProvider above it");
  return uploads;
}
