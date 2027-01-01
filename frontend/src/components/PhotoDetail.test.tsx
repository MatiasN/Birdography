import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import type { Camera, Photo } from "@/api";
import PhotoDetail from "@/components/PhotoDetail";
import ResponsivePanel from "@/components/ResponsivePanel";
import { deferred, makePhoto, makeRegion, makeSpecies, mockApi } from "@/test/api";
import { clickMap } from "@/test/leaflet";
import { stubMatchMedia } from "@/test/media";
import { renderAt } from "@/test/router";

vi.mock("react-leaflet", () => import("@/test/leaflet"));

function renderDetail(photo: Photo) {
  const onChange = vi.fn<(photo: Photo) => void>();
  render(<PhotoDetail photo={photo} onChange={onChange} />, { wrapper: MemoryRouter });
  return { onChange };
}

const markers = () => screen.queryAllByTestId("marker").map((m) => [m.dataset.center, m.dataset.color]);

const UNDATED = { taken_at: null, taken_at_local: null, taken_offset_minutes: null };
const taken = () => screen.getByText("Taken").nextElementSibling;
const date = () => screen.getByLabelText<HTMLInputElement>("Date");
const time = () => screen.getByLabelText<HTMLInputElement>("Time, if you know it");

const NO_CAMERA = { camera: null, camera_make: null, camera_model: null };
const CAMERAS: Camera[] = [
  { make: "Nikon", model: "Z 5", photos: 6 },
  { make: null, model: "SM-G973U", photos: 1 },
];
const camera = () => screen.getByText("Camera").nextElementSibling;

describe("PhotoDetail", () => {
  it("shows the photo's metadata", () => {
    renderDetail(
      makePhoto({ taken_at_local: "2026-05-01T09:00:00", taken_offset_minutes: -180, taken_at_manual: true }),
    );
    expect(screen.getByText("Taken").nextElementSibling).toHaveTextContent(
      new RegExp(`${new Date("2026-05-01T09:00:00").toLocaleString()}.*UTC-03:00.*set by you`),
    );
    expect(screen.getByText("Nikon Z 5")).toBeInTheDocument();
    expect(screen.getByText("NIKKOR Z 100-400mm")).toBeInTheDocument();
    expect(screen.getByText("ISO 800")).toBeInTheDocument();
    expect(screen.getByText("f/5.6")).toBeInTheDocument();
    expect(screen.getByText("1/500 s")).toBeInTheDocument();
    expect(screen.getByText("400 mm")).toBeInTheDocument();
    expect(screen.getByText("JPEG, 8 × 8 · 1 KB")).toBeInTheDocument();
    expect(document.querySelector("img")).toHaveAttribute("src", "/api/photos/1/file?kind=preview");
  });

  it("offers no change to the date the camera recorded", () => {
    renderDetail(makePhoto());
    expect(taken()?.querySelector("button")).toBeNull();
  });

  it("adds a date to a photo without one, the time being optional", async () => {
    const saved = makePhoto({ taken_at_local: "2009-07-14T12:00:00", taken_time_known: false, taken_at_manual: true });
    const calls = mockApi({ "PATCH /photos/1": { body: saved } });
    const { onChange } = renderDetail(makePhoto(UNDATED));
    await userEvent.click(screen.getByRole("button", { name: "Add date" }));
    expect(date()).toHaveFocus();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    await userEvent.type(date(), "2009-07-14");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(calls[0].body).toEqual({ taken_at_local: "2009-07-14T12:00:00", taken_time_known: false });
    expect(onChange).toHaveBeenCalledExactlyOnceWith(saved);
    expect(screen.getByRole("button", { name: "Add date" })).toHaveFocus(); // the page would now show the saved photo
  });

  it("refuses a day still to come", async () => {
    const calls = mockApi({});
    renderDetail(makePhoto(UNDATED));
    await userEvent.click(screen.getByRole("button", { name: "Add date" }));
    await userEvent.type(date(), "2999-01-01");
    expect(date()).toBeInvalid();
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(calls).toHaveLength(0);
  });

  it("shows only the day when the time isn't known", () => {
    renderDetail(makePhoto({ taken_at_local: "2009-07-14T12:00:00", taken_time_known: false, taken_at_manual: true }));
    expect(taken()).toHaveTextContent(`${new Date("2009-07-14T12:00:00").toLocaleDateString()} · set by you`);
    expect(taken()).not.toHaveTextContent(/12:00|UTC/);
  });

  it("changes a date set by hand, or leaves it", async () => {
    const calls = mockApi({ "PATCH /photos/1": { body: makePhoto() } });
    renderDetail(makePhoto({ taken_at_local: "2009-07-14T08:30:00", taken_at_manual: true }));
    await userEvent.click(screen.getByRole("button", { name: "Change the date" }));
    expect([date().value, time().value]).toEqual(["2009-07-14", "08:30"]);
    await userEvent.keyboard("{Escape}");
    expect(screen.getByRole("button", { name: "Change the date" })).toHaveFocus();
    await userEvent.click(screen.getByRole("button", { name: "Change the date" }));
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(calls).toHaveLength(0);
    await userEvent.click(screen.getByRole("button", { name: "Change the date" }));
    await userEvent.clear(time());
    await userEvent.type(time(), "19:05");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(calls[0].body).toEqual({ taken_at_local: "2009-07-14T19:05:00", taken_time_known: true });
  });

  it("removes a date set by hand, and says when that fails", async () => {
    const calls = mockApi({ "PATCH /photos/1": { status: 500, body: { detail: "Out of order" } } });
    renderDetail(makePhoto({ taken_at_manual: true }));
    await userEvent.click(screen.getByRole("button", { name: "Remove the date" }));
    expect(calls[0].body).toEqual({ taken_at_local: null });
    expect(screen.getByRole("alert")).toHaveTextContent("Out of order");
  });

  it("offers no change to the camera the file names", () => {
    renderDetail(makePhoto());
    expect(camera()?.querySelector("button")).toBeNull();
  });

  it("gives a photo one of the cameras the user has, with one tap", async () => {
    const saved = makePhoto({ camera_manual: true });
    const cameras = deferred();
    const calls = mockApi({ "GET /photos/cameras": cameras.promise, "PATCH /photos/1": { body: saved } });
    const { onChange } = renderDetail(makePhoto(NO_CAMERA));
    await userEvent.click(screen.getByRole("button", { name: "Add camera" }));
    expect(camera()).toHaveTextContent("Loading…");
    cameras.resolve({ body: CAMERAS });
    const list = within(await screen.findByRole("list", { name: "Your cameras" }));
    expect(list.getAllByRole("button").map((b) => b.textContent)).toEqual(["Nikon Z 56", "SM-G973U1"]); // with counts
    expect(list.getByRole("button", { name: /Nikon Z 5/ })).toHaveFocus();
    await userEvent.click(list.getByRole("button", { name: /Nikon Z 5/ }));
    expect(calls.at(-1)?.body).toEqual({ camera_make: "Nikon", camera_model: "Z 5" });
    expect(onChange).toHaveBeenCalledExactlyOnceWith(saved);
  });

  it("takes another camera, by its brand or its model", async () => {
    const calls = mockApi({ "GET /photos/cameras": { body: CAMERAS }, "PATCH /photos/1": { body: makePhoto() } });
    renderDetail(makePhoto(NO_CAMERA));
    await userEvent.click(screen.getByRole("button", { name: "Add camera" }));
    await userEvent.click(await screen.findByRole("button", { name: "Another camera" }));
    expect(screen.getByRole("textbox", { name: "Brand" })).toHaveFocus();
    await userEvent.type(screen.getByRole("textbox", { name: "Brand" }), " ");
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    await userEvent.type(screen.getByRole("textbox", { name: "Model" }), "Instamatic{Enter}");
    expect(calls.at(-1)?.body).toEqual({ camera_make: null, camera_model: "Instamatic" });
  });

  it.each([
    ["there are none", { body: [] }],
    ["they can't be loaded", { status: 500 }],
  ])("asks for the brand and model at once when of the user's cameras %s", async (_, answer) => {
    const calls = mockApi({ "GET /photos/cameras": answer, "PATCH /photos/1": { body: makePhoto() } });
    renderDetail(makePhoto(NO_CAMERA));
    await userEvent.click(screen.getByRole("button", { name: "Add camera" }));
    await userEvent.type(await screen.findByRole("textbox", { name: "Brand" }), "Kodak{Enter}");
    expect(calls.at(-1)?.body).toEqual({ camera_make: "Kodak", camera_model: null });
  });

  it("changes or removes a camera set by hand, or leaves it", async () => {
    const calls = mockApi({ "GET /photos/cameras": { body: CAMERAS }, "PATCH /photos/1": { body: makePhoto() } });
    renderDetail(makePhoto({ camera_manual: true }));
    expect(camera()).toHaveTextContent("Nikon Z 5 · set by you");
    await userEvent.click(screen.getByRole("button", { name: "Change the camera" }));
    expect(await screen.findByRole("button", { name: /Nikon Z 5/ })).toHaveAttribute("aria-pressed", "true");
    await userEvent.keyboard("{ArrowDown}{Escape}");
    expect(screen.getByRole("button", { name: "Change the camera" })).toHaveFocus();
    expect(calls).toHaveLength(1);
    await userEvent.click(screen.getByRole("button", { name: "Remove the camera" }));
    expect(calls.at(-1)?.body).toEqual({ camera_make: null, camera_model: null });
  });

  it("leaves out what is unknown", () => {
    renderDetail(
      makePhoto({
        taken_at_local: null,
        taken_offset_minutes: null,
        ...NO_CAMERA,
        lens: null,
        iso: null,
        aperture: null,
        shutter_seconds: null,
        focal_length_mm: null,
        files: [],
      }),
    );
    expect(screen.getByText("No date")).toBeInTheDocument();
    expect(screen.queryByText(/UTC|ISO|NIKON|set by you/)).not.toBeInTheDocument();
    expect(screen.getByText("Camera").nextElementSibling).toHaveTextContent("Unknown");
    for (const label of ["Lens", "Settings", "Keywords", "File"]) {
      expect(screen.queryByText(label)).not.toBeInTheDocument();
    }
  });

  it("names the region the photo was taken in, or the country alone where that is all there is", () => {
    renderDetail(makePhoto({ region: makeRegion() }));
    expect(screen.getByText("Lisboa, Portugal")).toBeInTheDocument();
    renderDetail(
      makePhoto({ region: makeRegion({ code: "GI", name: "Gibraltar", country_code: "GI", country: "Gibraltar" }) }),
    );
    expect(screen.getByText("Gibraltar")).toBeInTheDocument();
  });

  it("lists the keywords saved in the file", () => {
    renderDetail(makePhoto({ keywords: ["Tejo estuary", "Winter"] }));
    expect(screen.getByText("Keywords").nextSibling).toHaveTextContent("Tejo estuary, Winter");
  });

  it("links to the place the photo belongs to", () => {
    renderDetail(makePhoto({ location: { id: 5, name: "Salreu" }, region: makeRegion() }));
    const link = screen.getByRole("link", { name: "Salreu" });
    expect(link).toHaveAttribute("href", "/catalogue/places/5");
    expect(link.parentElement).toHaveTextContent("Salreu · Lisboa, Portugal");
  });

  it("links to a place at sea that has no name yet", () => {
    renderDetail(makePhoto({ location: { id: 6, name: null } }));
    expect(screen.getByRole("link", { name: "Unnamed place" }).parentElement).toHaveTextContent(/^Unnamed place$/);
  });

  it("explains where the position comes from", () => {
    renderDetail(makePhoto({ lat: 37, lon: -8, point_manual: false }));
    expect(screen.getByText("Position from the camera's GPS.")).toBeInTheDocument();
    expect(screen.getByTestId("map")).toHaveAttribute("data-center", "37,-8");
    expect(screen.getByTestId("map")).toHaveAttribute("data-zoom", "12");
    expect(markers()).toEqual([["37,-8", "#047857"]]);
    expect(screen.queryByRole("button", { name: "Remove my position" })).not.toBeInTheDocument();
  });

  it("offers to remove a position chosen by hand", async () => {
    const calls = mockApi({ "PATCH /photos/1": { body: makePhoto({ point_manual: false }) } });
    const { onChange } = renderDetail(makePhoto({ point_manual: true }));
    expect(screen.getByText("Position chosen by you.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Remove my position" }));
    expect(calls[0].body).toEqual({ lat: null, lon: null });
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ point_manual: false }));
  });

  it("places a photo without a position from the full-screen map", async () => {
    const saved = makePhoto({ lat: 38.5, lon: -9.25, point_manual: true });
    const calls = mockApi({
      "GET /photos/locations": { body: [] },
      "GET /locations": { body: [] },
      "PATCH /photos/1": { body: saved },
    });
    const { onChange } = renderDetail(makePhoto({ lat: null, lon: null }));
    expect(screen.getByText("No position. Choose where this photo was taken on the map.")).toBeInTheDocument();
    expect(screen.getByTestId("map")).toHaveAttribute("data-zoom", "6");
    expect(markers()).toEqual([]);

    await userEvent.click(screen.getByRole("button", { name: "Choose on the map" }));
    expect(screen.getByRole("dialog", { name: "Where it was taken" })).toBeInTheDocument();
    clickMap(38.5, -9.25);
    await userEvent.click(screen.getByRole("button", { name: "Use this spot" }));
    expect(calls.at(-1)).toEqual({ method: "PATCH", path: "/photos/1", body: { lat: 38.5, lon: -9.25 } });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(onChange).toHaveBeenCalledExactlyOnceWith(saved);
  });

  it("names the place of the spot with it", async () => {
    const saved = makePhoto({ lat: 38.5, lon: -9.25, point_manual: true, location: { id: 5, name: "Cabo da Roca" } });
    const calls = mockApi({
      "GET /photos/locations": { body: [] },
      "GET /locations": { body: [] },
      "PATCH /photos/1": { body: saved },
    });
    const { onChange } = renderDetail(makePhoto({ lat: null, lon: null }));
    await userEvent.click(screen.getByRole("button", { name: "Choose on the map" }));
    clickMap(38.5, -9.25);
    await userEvent.type(await screen.findByRole("textbox", { name: "Name of the place" }), "Cabo da Roca{Enter}");
    await waitFor(() => expect(onChange).toHaveBeenCalledExactlyOnceWith(saved));
    expect(calls.at(-1)?.body).toEqual({ lat: 38.5, lon: -9.25, place_name: "Cabo da Roca" });
  });

  it("opens the full-screen map from the small one, at the photo's position; Back closes it", async () => {
    mockApi({ "GET /photos/locations": { body: [] }, "GET /locations": { body: [] } });
    const router = renderAt(
      <PhotoDetail photo={makePhoto({ lat: 37, lon: -8 })} onChange={() => undefined} />,
      "/x?photo=1",
    );
    expect(screen.getByRole("button", { name: "Change" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Open the map" }));
    expect(screen.getByTestId("map-marker")).toHaveAttribute("data-position", "37,-8");
    expect(router.state.location.search).toBe("?photo=1"); // the same address, one step further

    await act(() => router.navigate(-1));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(router.state.location.search).toBe("?photo=1");
  });

  it("Escape closes the date's form but not the panel around it", async () => {
    const onClose = vi.fn<() => void>();
    stubMatchMedia(false, true); // the side panel, which closes on Escape itself
    renderAt(
      <ResponsivePanel title="Photo" onClose={onClose}>
        <PhotoDetail photo={makePhoto(UNDATED)} onChange={() => undefined} />
      </ResponsivePanel>,
      "/x?photo=1",
    );
    await userEvent.click(screen.getByRole("button", { name: "Add date" }));
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByLabelText("Date")).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("Escape closes the full-screen map but not the panel around it; a second Escape does", async () => {
    mockApi({ "GET /photos/locations": { body: [] }, "GET /locations": { body: [] } });
    stubMatchMedia(false, true); // the side panel, which closes on Escape itself
    const onClose = vi.fn<() => void>();
    renderAt(
      <ResponsivePanel title="Photo" onClose={onClose}>
        <PhotoDetail photo={makePhoto()} onChange={() => undefined} />
      </ResponsivePanel>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Change" }));
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Change" })).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("disables removing the position while that is saved", async () => {
    const reply = deferred();
    mockApi({ "PATCH /photos/1": reply.promise });
    renderDetail(makePhoto({ point_manual: true }));
    await userEvent.click(screen.getByRole("button", { name: "Remove my position" }));
    expect(screen.getByRole("button", { name: "Remove my position" })).toBeDisabled();
    reply.resolve({ body: makePhoto() });
    expect(await screen.findByRole("button", { name: "Remove my position" })).toBeEnabled();
  });

  it.each([
    [
      "the API's message",
      () => mockApi({ "PATCH /photos/1": { status: 400, body: { detail: "lat and lon go together" } } }),
      "lat and lon go together",
    ],
    [
      "a generic message on network errors",
      () =>
        vi.stubGlobal("fetch", () => {
          throw new TypeError("offline");
        }),
      "Could not save the position",
    ],
  ])("shows %s when saving fails", async (_, setup, message) => {
    setup();
    const { onChange } = renderDetail(makePhoto({ point_manual: true }));
    await userEvent.click(screen.getByRole("button", { name: "Remove my position" }));
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("writes long exposures in seconds and big files in MB, without unknown dimensions", () => {
    const original = makePhoto().files[0];
    renderDetail(
      makePhoto({
        shutter_seconds: 2,
        iso: null,
        files: [{ ...original, format: "nef", width: null, height: null, size_bytes: 52.3 * 1024 * 1024 }],
      }),
    );
    expect(screen.getByText("2 s")).toBeInTheDocument();
    expect(screen.getByText("NEF · 52.3 MB")).toBeInTheDocument();
  });
});

const section = () => screen.getByRole("heading", { name: "Species" }).parentElement!;
const star = (name: string) => screen.getByRole("button", { name: `Use as the picture of ${name}` });

describe("PhotoDetail's species", () => {
  const heron = makeSpecies({ id: 1 });
  const egret = makeSpecies({ id: 2, scientific_name: "Egretta garzetta", name_en: "Little Egret", name_pt: null });

  it("lists them with their other names, or says there are none", () => {
    renderDetail(makePhoto({ species: [heron, egret] }));
    const items = within(section()).getAllByRole("listitem");
    expect(items[0]).toHaveTextContent("Grey HeronGarça-real · Ardea cinerea");
    expect(items[1]).toHaveTextContent("Little EgretEgretta garzetta");
  });

  it("says when there are none", () => {
    renderDetail(makePhoto());
    expect(within(section()).getByText("No species yet")).toBeInTheDocument();
  });

  it("removes one and saves at once", async () => {
    const saved = makePhoto({ species: [egret] });
    const calls = mockApi({ "PATCH /photos/1": { body: saved } });
    const { onChange } = renderDetail(makePhoto({ species: [heron, egret] }));
    await userEvent.click(screen.getByRole("button", { name: "Remove Grey Heron" }));
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(saved));
    expect(calls[0].body).toEqual({ species_ids: [2] });
  });

  it("adds one with the picker, after the others", async () => {
    const saved = makePhoto({ species: [heron, egret] });
    const calls = mockApi({
      "GET /species?q=egret&limit=8": { body: [heron, egret] },
      "PATCH /photos/1": { body: saved },
    });
    const { onChange } = renderDetail(makePhoto({ species: [heron] }));
    await userEvent.click(screen.getByRole("button", { name: "Add species" }));
    const field = screen.getByRole("combobox", { name: "Add species" });
    expect(field).toHaveFocus();
    await userEvent.type(field, "egret");
    const options = await screen.findAllByRole("option");
    expect(options[0]).toHaveTextContent("Little Egret"); // the heron is on the photo already
    await userEvent.click(options[0]);
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(saved));
    expect(calls.at(-1)?.body).toEqual({ species_ids: [1, 2] });
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });

  it("has a star for each, filled for those it is the favourite of", () => {
    renderDetail(makePhoto({ species: [heron, egret], favourite_of: [2] }));
    expect(star("Grey Heron")).toHaveAttribute("aria-pressed", "false");
    expect(star("Little Egret")).toHaveAttribute("aria-pressed", "true");
  });

  it.each([
    ["makes it the picture of a species", "PUT", [], [1]],
    ["goes back to the newest when pressed again", "DELETE", [1], []],
  ])("%s", async (_, method, before, after) => {
    const saved = makePhoto({ species: [heron], favourite_of: after });
    const calls = mockApi({ [`${method} /photos/1/favourite/1`]: { body: saved } });
    const { onChange } = renderDetail(makePhoto({ species: [heron], favourite_of: before }));
    await userEvent.click(star("Grey Heron"));
    await waitFor(() => expect(onChange).toHaveBeenCalledExactlyOnceWith(saved));
    expect(calls).toHaveLength(1);
  });

  it.each([
    [
      "the API's message",
      { status: 400, body: { detail: "The photo doesn't show that species" } },
      "The photo doesn't show that species",
    ],
    [
      "a plain one on a network error",
      () => {
        throw new TypeError("offline");
      },
      "Could not save the favourite",
    ],
  ])("shows %s when starring fails", async (_, reply, message) => {
    mockApi({ "PUT /photos/1/favourite/1": reply });
    const { onChange } = renderDetail(makePhoto({ species: [heron] }));
    await userEvent.click(star("Grey Heron"));
    expect(await within(section()).findByText(message)).toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("hides the picker with Done", async () => {
    renderDetail(makePhoto());
    await userEvent.click(screen.getByRole("button", { name: "Add species" }));
    await userEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });

  it("doesn't offer to merge a species of the list that has no eBird code", () => {
    const crow = makeSpecies({ id: 7, scientific_name: "Corvus corone", name_en: "Carrion Crow", ebird_code: null });
    renderDetail(makePhoto({ species: [{ ...crow, taxon_order: 6000 }] }));
    expect(screen.queryByRole("button", { name: /^Merge/ })).not.toBeInTheDocument();
  });

  it("merges a species added by hand into the one it really is", async () => {
    const mine = makeSpecies({ id: 7, scientific_name: "Robinia fakeus", name_en: "My robin", ebird_code: null });
    const robin = makeSpecies({ id: 8, scientific_name: "Erithacus rubecula", name_en: "European Robin" });
    const after = makePhoto({ species: [robin] });
    const calls = mockApi({
      "GET /species?q=robin&limit=8": { body: [mine, robin] },
      "POST /species/7/merge-into/8": { body: robin },
      "GET /photos/1": { body: after },
    });
    const { onChange } = renderDetail(makePhoto({ species: [mine, heron] }));
    expect(screen.queryByRole("button", { name: "Merge Grey Heron into another species" })).not.toBeInTheDocument();
    const toggle = screen.getByRole("button", { name: "Merge My robin into another species" });
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText(/in every account, moves to it/)).toBeInTheDocument();
    await userEvent.click(toggle); // closes again
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    await userEvent.click(toggle);
    const field = screen.getByRole("combobox", { name: "Species My robin really is" });
    await userEvent.type(field, "robin");
    const options = await screen.findAllByRole("option");
    expect(options).toHaveLength(1); // itself left out, and no "Add as a new species"
    await userEvent.click(options[0]);
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(after));
    expect(calls.map((c) => `${c.method} ${c.path}`)).toContain("POST /species/7/merge-into/8");
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });

  it.each([
    ["the API's message", { status: 404, body: { detail: "Species not found" } }, "Species not found"],
    [
      "a plain one on a network error",
      () => {
        throw new TypeError("offline");
      },
      "Could not merge the species",
    ],
  ])("shows %s when merging fails", async (_, reply, message) => {
    const mine = makeSpecies({ id: 7, scientific_name: "Robinia fakeus", name_en: "My robin", ebird_code: null });
    mockApi({ "GET /species?q=robin&limit=8": { body: [heron] }, "POST /species/7/merge-into/1": reply });
    const { onChange } = renderDetail(makePhoto({ species: [mine] }));
    await userEvent.click(screen.getByRole("button", { name: "Merge My robin into another species" }));
    await userEvent.type(screen.getByRole("combobox", { name: "Species My robin really is" }), "robin");
    await userEvent.click((await screen.findAllByRole("option"))[0]);
    expect(await within(section()).findByText(message)).toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });

  it.each([
    ["the API's message", { status: 400, body: { detail: "Unknown species" } }, "Unknown species"],
    [
      "a plain one on a network error",
      () => {
        throw new TypeError("offline");
      },
      "Could not save the species",
    ],
  ])("shows %s when saving fails", async (_, reply, message) => {
    mockApi({ "PATCH /photos/1": reply });
    const { onChange } = renderDetail(makePhoto({ species: [heron] }));
    await userEvent.click(screen.getByRole("button", { name: "Remove Grey Heron" }));
    expect(await within(section()).findByText(message)).toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Remove Grey Heron" })).toBeEnabled();
  });
});
