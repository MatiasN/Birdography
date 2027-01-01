import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import type { SpeciesCount, SpeciesRecord } from "@/api";
import { PAGE } from "@/hooks/usePhotoList";
import { NameLanguageContext } from "@/hooks/useSpeciesNames";
import SpeciesPage from "@/pages/SpeciesPage";
import { deferred, makePhoto, makeRegion, makeSpecies, mockApi, type Routes } from "@/test/api";

vi.mock("react-leaflet", () => import("@/test/leaflet"));

const HERON: SpeciesRecord = {
  ...makeSpecies({ id: 4, ebird_code: "graher1" }),
  family: "Ardeidae",
  order_name: "Pelecaniformes",
};
const COUNT: SpeciesCount = {
  species: HERON,
  photos: 2,
  cover_photo_id: 1,
  first_day: "2025-03-02",
  last_day: "2026-05-14",
};
const PHOTOS = `GET /photos?species_id=4&limit=${PAGE}&offset=0`;

/** The page of species 4, with a photo or two; `extra` replaces or adds answers. */
function open(extra: Routes = {}, path = "/species/4") {
  const calls = mockApi({
    "GET /species/4": { body: HERON },
    [PHOTOS]: { body: [makePhoto({ id: 1, species: [HERON] }), makePhoto({ id: 2, species: [HERON] })] },
    "GET /photos/species?species_id=4": { body: [{ ...COUNT, species: makeSpecies({ id: 9 }), photos: 1 }, COUNT] },
    "GET /photos/regions?species_id=4": { body: [{ region: makeRegion(), photos: 2 }] },
    ...extra,
  });
  const router = createMemoryRouter([{ path: "/species/:id", element: <SpeciesPage /> }], { initialEntries: [path] });
  render(
    <NameLanguageContext value="pt">
      <RouterProvider router={router} />
    </NameLanguageContext>,
  );
  return { calls, router };
}

const fact = (label: string) => screen.getByText(label).nextSibling?.textContent;
const tiles = () => screen.queryAllByRole("button").filter((b) => b.querySelector("img"));
const stars = () => screen.queryAllByRole("button", { name: "Use as the picture of Garça-real" });
/** For each tile, whether its star is filled. */
const marked = () => stars().map((star) => star.getAttribute("aria-pressed") === "true");
const day = (value: string) =>
  new Date(`${value}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

describe("Species page", () => {
  it("shows the names in all three languages, the family, and when and where it was photographed", async () => {
    open();
    expect(await screen.findByRole("heading", { level: 1, name: "Garça-real" })).toBeInTheDocument(); // the user's
    expect(fact("English")).toBe("Grey Heron");
    expect(fact("Portuguese")).toBe("Garça-real");
    expect(fact("Scientific")).toBe("Ardea cinerea");
    expect(fact("Family")).toBe("Ardeidae · Pelecaniformes");
    expect(await screen.findByText("2 photos")).toBeInTheDocument(); // not the other species in the same photos
    expect(fact("Photographed")).toBe(`${day("2025-03-02")} – ${day("2026-05-14")}`);
    expect(screen.getByRole("link", { name: "eBird" })).toHaveAttribute("href", "https://ebird.org/species/graher1");
    const places = within(await screen.findByRole("list", { name: "Where you photographed it" }));
    expect(places.getByRole("link", { name: /Lisboa/ })).toHaveAttribute("href", "/catalogue?species=4&region=PT-11");
  });

  it("shows its photos, and a photo's details from there; a change to the photo updates the counts", async () => {
    const { calls } = open({ "PATCH /photos/1": { body: makePhoto({ id: 1, species: [] }) } });
    await waitFor(() => expect(tiles()).toHaveLength(2));
    await userEvent.click(tiles()[0]);
    const details = await screen.findByRole("dialog", { name: "Garça-real" });
    await userEvent.click(await within(details).findByRole("button", { name: "Remove Garça-real" }));
    await waitFor(() => expect(calls.filter((c) => c.path === "/photos/species?species_id=4")).toHaveLength(2));
  });

  it("marks the favourite, and moves the mark when another photo is starred", async () => {
    const egret = makeSpecies({ id: 9, name_pt: "Garça-branca" });
    const photos = [
      makePhoto({ id: 1, species: [HERON, egret], favourite_of: [9] }), // another species' favourite: no mark here
      makePhoto({ id: 2, species: [HERON, egret], favourite_of: [4] }),
      makePhoto({ id: 3, species: [HERON] }),
    ];
    open({
      [PHOTOS]: { body: photos },
      "PUT /photos/1/favourite/4": { body: { ...photos[0], favourite_of: [4, 9] } },
    });
    await waitFor(() => expect(marked()).toEqual([false, true, false]));
    await userEvent.click(tiles()[0]);
    await userEvent.click(await screen.findByRole("button", { name: "Use as the picture of Garça-real" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Use as the picture of Garça-real" })).toHaveAttribute(
        "aria-pressed",
        "true",
      ),
    );
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(marked()).toEqual([true, false, false]));
  });

  it("stars a photo from its tile, without opening it", async () => {
    const photos = [makePhoto({ id: 1, species: [HERON] }), makePhoto({ id: 2, species: [HERON], favourite_of: [4] })];
    const { calls, router } = open({
      [PHOTOS]: { body: photos },
      "PUT /photos/1/favourite/4": { body: { ...photos[0], favourite_of: [4] } },
      "DELETE /photos/1/favourite/4": { body: photos[0] },
    });
    await waitFor(() => expect(marked()).toEqual([false, true]));
    await userEvent.click(stars()[0]);
    await waitFor(() => expect(marked()).toEqual([true, false]));
    await userEvent.click(stars()[0]);
    await waitFor(() => expect(marked()).toEqual([false, false]));
    expect(calls.filter(({ path }) => path.includes("favourite")).map(({ method }) => method)).toEqual([
      "PUT",
      "DELETE",
    ]);
    expect(router.state.location.search).toBe("");
  });

  it("says on the tile when starring it fails", async () => {
    open({
      "PUT /photos/1/favourite/4": () => {
        throw new TypeError("offline");
      },
    });
    await waitFor(() => expect(stars()).toHaveLength(2));
    await userEvent.click(stars()[0]);
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Could not save the favourite");
    expect(alert.parentElement).toContainElement(tiles()[0]);
    expect(stars()[0]).toHaveAttribute("aria-pressed", "false");
  });

  it("does with what a hand-added species has", async () => {
    open({
      "GET /species/4": {
        body: { ...HERON, name_en: null, name_pt: null, ebird_code: null, family: null, order_name: null },
      },
      "GET /photos/species?species_id=4": { body: [{ ...COUNT, first_day: null, last_day: null }] },
      "GET /photos/regions?species_id=4": { body: [] },
    });
    expect(await screen.findByRole("heading", { level: 1, name: "Ardea cinerea" })).toBeInTheDocument();
    expect(await screen.findByText("2 photos")).toBeInTheDocument();
    expect(fact("English")).toBe("—");
    expect(fact("Portuguese")).toBe("—");
    for (const absent of ["Family", "Photographed", "eBird"])
      expect(screen.queryByText(absent)).not.toBeInTheDocument();
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });

  it("names the family without its order, and one day once", async () => {
    open({
      "GET /species/4": { body: { ...HERON, order_name: null } },
      "GET /photos/species?species_id=4": { body: [{ ...COUNT, first_day: "2026-05-14" }] },
    });
    expect(await screen.findByText("Photographed")).toBeInTheDocument();
    expect(fact("Photographed")).toBe(day("2026-05-14"));
    expect(fact("Family")).toBe("Ardeidae");
  });

  it("says when it hasn't been photographed", async () => {
    open({
      [PHOTOS]: { body: [] },
      "GET /photos/species?species_id=4": { body: [] },
      "GET /photos/regions?species_id=4": { body: [] },
    });
    expect(await screen.findByRole("heading", { name: "Not photographed yet" })).toBeInTheDocument();
    expect(screen.queryByText(/^\d+ photo/)).not.toBeInTheDocument();
  });

  it("still shows the species when the counts, places and photos can't be loaded", async () => {
    const failed = { status: 500, body: {} };
    open({
      [PHOTOS]: failed,
      "GET /photos/species?species_id=4": failed,
      "GET /photos/regions?species_id=4": failed,
    });
    expect(await screen.findByText("Could not load the photos")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Garça-real");
    expect(screen.queryByText("Not photographed yet")).not.toBeInTheDocument();
  });

  it("says when there is no such species", async () => {
    open({ "GET /species/99": { status: 404, body: { detail: "Species not found" } } }, "/species/99");
    expect(await screen.findByRole("heading", { name: "No such species" })).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Your species" })[0]).toHaveAttribute("href", "/species");
  });

  it("says when the species can't be loaded, which isn't the same", async () => {
    const { router } = open({
      "GET /species/4": () => {
        throw new TypeError("offline");
      },
      "GET /species/5": { status: 502 },
      "GET /species/x": { status: 422, body: { detail: [{ msg: "not a number" }] } },
    });
    expect(await screen.findByText("Could not load the species")).toBeInTheDocument();
    expect(screen.queryByText("No such species")).not.toBeInTheDocument();
    await act(() => router.navigate("/species/x"));
    expect(await screen.findByText("No such species")).toBeInTheDocument();
    await act(() => router.navigate("/species/5"));
    expect(await screen.findByText("Could not load the species")).toBeInTheDocument();
  });

  it("ignores an answer for a species the user has left", async () => {
    const slow = deferred();
    const gone = deferred();
    const { router } = open({ "GET /species/7": slow.promise, "GET /species/8": gone.promise }, "/species/7");
    await act(() => router.navigate("/species/8"));
    await act(() => router.navigate("/species/4"));
    await screen.findByRole("heading", { level: 1, name: "Garça-real" });
    await act(async () => {
      slow.resolve({ body: { ...HERON, id: 7, name_pt: "Outra" } });
      gone.resolve({ status: 404, body: {} });
      await Promise.all([slow.promise, gone.promise]);
    });
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Garça-real");
  });
});
