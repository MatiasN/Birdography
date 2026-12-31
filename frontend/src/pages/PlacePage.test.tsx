import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import type { PlaceCount } from "@/api";
import { PAGE } from "@/hooks/usePhotoList";
import { dayLabel } from "@/lib/filters";
import PlacePage from "@/pages/PlacePage";
import { deferred, makePhoto, makePlace, makeSpecies, mockApi, type Routes } from "@/test/api";

vi.mock("react-leaflet", () => import("@/test/leaflet"));

const HERON = makeSpecies({ id: 4 });
const count = (location: PlaceCount["location"], rest: Partial<PlaceCount> = {}): PlaceCount => ({
  location,
  photos: 1,
  species: 1,
  cover_photo_id: 1,
  first_day: null,
  last_day: null,
  ...rest,
});
const HERE = count(makePlace(), { photos: 2, first_day: "2025-03-02", last_day: "2026-05-14" });
const NEAR = count(makePlace({ id: 6, name: null, lat: 40.745 }), { photos: 3 });
const FAR = count(makePlace({ id: 7, name: "Ludo", lat: 37.03, lon: -7.98 }));
const PHOTOS = `GET /photos?location_id=5&limit=${PAGE}&offset=0`;

function open(extra: Routes = {}, path = "/catalogue/places/5") {
  const calls = mockApi({
    "GET /locations/5": { body: makePlace() },
    [PHOTOS]: { body: [makePhoto({ id: 1, species: [HERON] }), makePhoto({ id: 2 })] },
    "GET /photos/species?location_id=5": {
      body: [{ species: HERON, photos: 1, cover_photo_id: 1, first_day: null, last_day: null }],
    },
    "GET /photos/locations": { body: [FAR, HERE, NEAR] },
    ...extra,
  });
  const router = createMemoryRouter([{ path: "/catalogue/places/:id", element: <PlacePage /> }], {
    initialEntries: [path],
  });
  render(<RouterProvider router={router} />);
  return { calls, router };
}

const heading = () => screen.findByRole("heading", { level: 1 });
const fact = (label: string) => screen.queryByText(label)?.nextSibling?.textContent;
const tiles = () => screen.queryAllByRole("button").filter((b) => b.querySelector("img"));

describe("Place page", () => {
  it("shows the name, where it is, when it was visited and every species photographed there", async () => {
    open();
    expect(await heading()).toHaveTextContent("Salreu");
    await waitFor(() => expect(fact("Photos")).toBe("2"));
    expect(fact("Region")).toBe("Aveiro, Portugal");
    expect(fact("Visited")).toBe(`${dayLabel("2025-03-02")} – ${dayLabel("2026-05-14")}`);
    expect(await screen.findByTestId("map")).toHaveAttribute("data-center", "40.735,-8.585");
    expect(screen.getByRole("heading", { name: "1 species here" })).toBeInTheDocument();
    const species = within(screen.getByRole("list", { name: "Species here" }));
    expect(species.getByRole("link", { name: /Grey Heron/ })).toHaveAttribute("href", "/species/4");
    expect(screen.getByRole("link", { name: "Your places" })).toHaveAttribute("href", "/catalogue?view=places");
  });

  it("shows its photos; a change to one updates the rest of the page", async () => {
    const { calls } = open({ "PATCH /photos/1": { body: makePhoto({ id: 1 }) } });
    await waitFor(() => expect(tiles()).toHaveLength(2));
    await userEvent.click(tiles()[0]);
    const details = await screen.findByRole("dialog", { name: "Grey Heron" });
    await userEvent.click(await within(details).findByRole("button", { name: "Remove Grey Heron" }));
    await waitFor(() => expect(calls.filter((c) => c.path === "/photos/species?location_id=5")).toHaveLength(2));
  });

  it("gets a name", async () => {
    const { calls } = open({
      "GET /locations/5": { body: makePlace({ name: null }) },
      "PATCH /locations/5": { body: makePlace({ name: "BioRia" }) },
    });
    expect(await heading()).toHaveTextContent("Unnamed place");
    await userEvent.click(screen.getByRole("button", { name: "Name it" }));
    const field = screen.getByRole("textbox", { name: "Name of the place" });
    expect(field).toHaveFocus();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    await userEvent.type(field, "BioRia{Enter}");
    expect(await heading()).toHaveTextContent("BioRia");
    expect(calls.find((c) => c.method === "PATCH")?.body).toEqual({ name: "BioRia" });
  });

  it("keeps the old name when the change is cancelled or fails", async () => {
    open({ "PATCH /locations/5": { status: 500, body: { detail: "boom" } } });
    await heading();
    await userEvent.click(screen.getByRole("button", { name: "Rename" }));
    expect(screen.getByRole("textbox")).toHaveValue("Salreu");
    await userEvent.type(screen.getByRole("textbox"), " Norte{Enter}");
    expect(await screen.findByText("boom")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(await heading()).toHaveTextContent("Salreu");
    await userEvent.click(screen.getByRole("button", { name: "Rename" }));
    expect(screen.getByRole("textbox")).toHaveValue("Salreu"); // not what was typed before
    await userEvent.keyboard("{Escape}");
    expect(await heading()).toHaveTextContent("Salreu");
  });

  it("merges into another place, the nearest offered first, once confirmed", async () => {
    const { calls, router } = open({
      "POST /locations/5/merge-into/6": { body: NEAR.location },
      "GET /locations/6": { body: NEAR.location },
      [`GET /photos?location_id=6&limit=${PAGE}&offset=0`]: { body: [] },
      "GET /photos/species?location_id=6": { body: [] },
    });
    await userEvent.click(await screen.findByRole("button", { name: "Merge" }));
    const menu = within(await screen.findByRole("dialog"));
    expect(menu.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "Unnamed place3 photos1.1 km",
      "Ludo1 photo415 km",
    ]);
    expect(menu.queryByRole("button", { name: /^Merge into/ })).not.toBeInTheDocument();
    await userEvent.click(menu.getByRole("button", { name: /Ludo/ }));
    await userEvent.click(menu.getByRole("button", { name: /Unnamed place/ })); // on second thoughts
    expect(calls.some((c) => c.method === "POST")).toBe(false);
    await userEvent.click(menu.getByRole("button", { name: "Merge into “Unnamed place”" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/catalogue/places/6"));
    expect(await heading()).toHaveTextContent("Unnamed place");
  });

  it("says when the merge fails", async () => {
    open({ "POST /locations/5/merge-into/7": { status: 404, body: { detail: "Location not found" } } });
    await userEvent.click(await screen.findByRole("button", { name: "Merge" }));
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: /Ludo/ }));
    await userEvent.click(screen.getByRole("button", { name: "Merge into “Ludo”" }));
    expect(await screen.findByText("Location not found")).toBeInTheDocument();
  });

  it("does without photos, a region and other places", async () => {
    open({
      "GET /locations/5": { body: makePlace({ region: null }) },
      [PHOTOS]: { body: [] },
      "GET /photos/species?location_id=5": { body: [] },
      "GET /photos/locations": { body: [] },
    });
    expect(await screen.findByRole("heading", { name: "No photos here" })).toBeInTheDocument();
    for (const label of ["Region", "Photos", "Visited"]) expect(fact(label)).toBeUndefined();
    expect(screen.queryByRole("button", { name: "Merge" })).not.toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Species here" })).not.toBeInTheDocument();
  });

  it("still shows the place when the rest can't be loaded", async () => {
    const failed = { status: 500, body: {} };
    open({ [PHOTOS]: failed, "GET /photos/species?location_id=5": failed, "GET /photos/locations": failed });
    expect(await screen.findByText("Could not load the photos")).toBeInTheDocument();
    expect(await heading()).toHaveTextContent("Salreu");
  });

  it("says when there is no such place, or when it can't be loaded", async () => {
    const { router } = open(
      {
        "GET /locations/99": { status: 404, body: { detail: "Location not found" } },
        "GET /locations/98": () => {
          throw new TypeError("offline");
        },
        "GET /locations/97": { status: 502 },
      },
      "/catalogue/places/99",
    );
    expect(await screen.findByRole("heading", { name: "No such place" })).toBeInTheDocument();
    await act(() => router.navigate("/catalogue/places/98"));
    expect(await screen.findByText("Could not load the place")).toBeInTheDocument();
    expect(screen.queryByText("No such place")).not.toBeInTheDocument();
    await act(() => router.navigate("/catalogue/places/99"));
    await act(() => router.navigate("/catalogue/places/97"));
    expect(await screen.findByText("Could not load the place")).toBeInTheDocument();
  });

  it("ignores an answer for a place the user has left", async () => {
    const slow = deferred();
    const gone = deferred();
    const { router } = open(
      { "GET /locations/8": slow.promise, "GET /locations/9": gone.promise },
      "/catalogue/places/8",
    );
    await act(() => router.navigate("/catalogue/places/9"));
    await act(() => router.navigate("/catalogue/places/5"));
    await heading();
    await act(async () => {
      slow.resolve({ body: makePlace({ id: 8, name: "Elsewhere" }) });
      gone.resolve({ status: 404, body: {} });
      await Promise.all([slow.promise, gone.promise]);
    });
    expect(await heading()).toHaveTextContent("Salreu");
  });
});
