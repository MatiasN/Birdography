import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { describe, expect, it } from "vitest";
import type { Place, PlaceCount } from "@/api";
import { dayLabel } from "@/lib/filters";
import MyPlaces from "@/pages/MyPlaces";
import { deferred, makePlace, makeRegion, mockApi, type Routes } from "@/test/api";

const visited = (location: Place, photos: number, last_day: string | null = null): PlaceCount => ({
  location,
  photos,
  species: 1,
  cover_photo_id: 40 + location.id,
  first_day: last_day,
  last_day,
});
const LUDO = makePlace({ id: 1, name: "Ludo", region: makeRegion({ code: "PT-08", name: "Faro" }) });
const SALREU = makePlace({ id: 2, name: "Salreu" });
const EMPTY = makePlace({ id: 3, name: "Murtosa" });
const NEW = makePlace({ id: 4, name: null });
const AT_SEA = makePlace({ id: 5, name: null, region: null });
/** Without a name, and only photos that are in the trash. */
const TRASHED = makePlace({ id: 6, name: null });

function open(extra: Routes = {}) {
  const calls = mockApi({
    "GET /locations": { body: [LUDO, EMPTY, SALREU, NEW, AT_SEA, TRASHED] },
    "GET /photos/locations": {
      body: [visited(AT_SEA, 1, "2026-05-14"), visited(SALREU, 12, "2026-05-02"), visited(NEW, 3), visited(LUDO, 2)],
    },
    ...extra,
  });
  const router = createMemoryRouter([{ path: "/profile/places", element: <MyPlaces /> }], {
    initialEntries: ["/profile/places"],
  });
  render(<RouterProvider router={router} />);
  return calls;
}

const rows = async () => within(await screen.findByRole("list", { name: "My places" })).getAllByRole("listitem");
const names = async () => (await rows()).map((row) => within(row).getByRole("link").textContent);
const field = () => screen.getByRole("textbox", { name: "Name of the place" });

describe("My places", () => {
  it("lists every place, those without a name first, then by name", async () => {
    open();
    expect(await names()).toEqual(["Unnamed place", "Unnamed place", "Ludo", "Murtosa", "Salreu"]);
    const [atSea, , , empty, salreu] = await rows();
    expect(atSea).toHaveTextContent(`At sea1 photo · ${dayLabel("2026-05-14")}`);
    expect(empty).toHaveTextContent("Aveiro, PortugalNo photos");
    expect(empty.querySelector("img")).toBeNull();
    expect(salreu).toHaveTextContent(`Aveiro, Portugal12 photos · ${dayLabel("2026-05-02")}`);
    expect(salreu.querySelector("img")).toHaveAttribute("src", "/api/photos/42/file?kind=thumbnail&v=3");
    expect(within(salreu).getByRole("link")).toHaveAttribute("href", "/catalogue/places/2");
    expect(screen.getByRole("link", { name: "Profile" })).toHaveAttribute("href", "/profile");
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument(); // few enough to see at once
  });

  it("names a place, which stays where it is in the list", async () => {
    const calls = open({ "PATCH /locations/4": { body: { ...NEW, name: "Bioria" } } });
    await userEvent.click(await screen.findByRole("button", { name: "Name it: Aveiro, Portugal, 3 photos" }));
    expect(field()).toHaveFocus();
    expect(field()).toHaveValue("");
    await userEvent.type(field(), "Bioria{Enter}");
    expect(await screen.findByRole("button", { name: "Rename Bioria" })).toHaveFocus();
    expect(await names()).toEqual(["Unnamed place", "Bioria", "Ludo", "Murtosa", "Salreu"]);
    expect(calls.at(-1)).toEqual({ method: "PATCH", path: "/locations/4", body: { name: "Bioria" } });
  });

  it("renames a place as often as you like, also one without photos", async () => {
    const routes: Routes = { "PATCH /locations/3": { body: { ...EMPTY, name: "Ria" } } };
    open(routes);
    await userEvent.click(await screen.findByRole("button", { name: "Rename Murtosa" }));
    expect(field()).toHaveValue("Murtosa");
    await userEvent.clear(field());
    await userEvent.type(field(), "Ria");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await userEvent.click(await screen.findByRole("button", { name: "Rename Ria" }));
    expect(field()).toHaveValue("Ria");
  });

  it("leaves the name as it was on Escape, and says when saving fails", async () => {
    const calls = open({ "PATCH /locations/1": { status: 500, body: { detail: "boom" } } });
    await userEvent.click(await screen.findByRole("button", { name: "Rename Ludo" }));
    await userEvent.type(field(), " Norte{Enter}");
    expect(await screen.findByText("boom")).toBeInTheDocument();
    expect(field()).toHaveValue("Ludo Norte");
    await userEvent.type(field(), "{Escape}");
    expect(screen.getByRole("button", { name: "Rename Ludo" })).toHaveFocus();
    expect(calls.filter(({ method }) => method === "PATCH")).toHaveLength(1);
  });

  it("has a search once there are many", async () => {
    const many = Array.from({ length: 9 }, (_, i) => makePlace({ id: i + 1, name: `Hide ${i + 1}` }));
    many[4] = { ...LUDO, id: 5 };
    open({ "GET /locations": { body: many }, "GET /photos/locations": { body: [] } });
    const search = await screen.findByRole("searchbox", { name: "Search places" });
    await userEvent.type(search, "faro");
    expect(await names()).toEqual(["Ludo"]);
    await userEvent.type(search, "x");
    expect(screen.getByRole("heading", { name: "No place matches" })).toBeInTheDocument();
  });

  it("explains where places come from while there are none", async () => {
    const reply = deferred();
    open({ "GET /locations": { body: [] }, "GET /photos/locations": reply.promise });
    expect(screen.queryByRole("heading", { level: 2 })).not.toBeInTheDocument();
    reply.resolve({ body: [] });
    expect(await screen.findByRole("heading", { name: "No places yet" })).toBeInTheDocument();
  });

  it.each(["GET /locations", "GET /photos/locations"])("says when they can't be loaded: %s", async (route) => {
    open({ [route]: { status: 500 } });
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Could not load your places"));
  });
});
