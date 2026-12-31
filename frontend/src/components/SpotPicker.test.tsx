import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PlaceCount } from "@/api";
import SpotPicker, { type Spot } from "@/components/SpotPicker";
import { dayLabel } from "@/lib/filters";
import { deferred, makePlace, makeRegion, mockApi, type Routes } from "@/test/api";
import { clickMap, dragPin, fakeMap } from "@/test/leaflet";

vi.mock("react-leaflet", () => import("@/test/leaflet"));

const visited = (id: number, name: string | null, rest: Partial<PlaceCount["location"]> = {}): PlaceCount => ({
  location: makePlace({ id, name, ...rest }),
  photos: 12,
  species: 3,
  cover_photo_id: 1,
  first_day: null,
  last_day: name && "2026-11-12",
});
const SALREU = visited(1, "Salreu");
const NEW = visited(2, null, { lat: 37.02, lon: -7.93, region: null });

async function open(start: Spot | null = null, routes: Routes = {}) {
  mockApi({ "GET /photos/locations": { body: [SALREU, NEW] }, ...routes });
  const onUse = vi.fn<(spot: Spot) => Promise<void>>(() => Promise.resolve());
  const onClose = vi.fn<() => void>();
  render(<SpotPicker title="Where it was taken" start={start} onUse={onUse} onClose={onClose} />);
  if (!routes["GET /photos/locations"]) await screen.findByRole("button", { name: "Your places" });
  return { onUse, onClose };
}

const pin = () => screen.queryByTestId("map-marker")?.dataset.position ?? null;
const use = () => screen.getByRole("button", { name: "Use this spot" });
const search = () => screen.getByRole("searchbox", { name: "Search for a place" });

describe("SpotPicker", () => {
  beforeEach(() => fakeMap.reset());

  it("puts the pin where the map is tapped, and uses it", async () => {
    const { onUse, onClose } = await open();
    expect(screen.getByRole("dialog", { name: "Where it was taken" })).toBeInTheDocument();
    expect(pin()).toBeNull();
    expect(use()).toBeDisabled();
    expect(screen.getByText("Tap the map where it was.")).toBeInTheDocument();

    clickMap(38.5, 360 - 9.25); // a map moved once around the world: the API refuses a longitude past 180
    expect(pin()).toBe("38.5,-9.25");
    expect(screen.getByText("38.5000, -9.2500")).toBeInTheDocument();
    dragPin(38.6, -9.5);
    expect(pin()).toBe("38.6,-9.5");
    await userEvent.click(screen.getByTestId("map-marker")); // a tap on the pin itself changes nothing
    await userEvent.click(use());
    expect(onUse).toHaveBeenCalledExactlyOnceWith({ lat: 38.6, lon: -9.5 });
    expect(onClose).not.toHaveBeenCalled(); // closing is up to whoever takes the spot
  });

  it("starts at the spot there already, which only counts once the pin has moved", async () => {
    await open({ lat: 37, lon: -8 });
    expect(screen.getByTestId("map")).toHaveAttribute("data-center", "37,-8");
    expect(pin()).toBe("37,-8");
    expect(use()).toBeDisabled();
    expect(screen.getByText("Tap the map or drag the pin to move it.")).toBeInTheDocument();
    expect(fakeMap.setView).not.toHaveBeenCalled(); // stays there, whatever the latest place is
    clickMap(37.1, -8);
    expect(use()).toBeEnabled();
  });

  it("opens where the user was last when there is no spot yet", async () => {
    await open();
    expect(fakeMap.setView).toHaveBeenCalledExactlyOnceWith([40.735, -8.585], 11);
  });

  it("stays on the whole country without any place, and offers no list of them", async () => {
    await open(null, { "GET /photos/locations": { body: [] } });
    await waitFor(() => expect(screen.getByTestId("map")).toHaveAttribute("data-zoom", "6"));
    expect(screen.queryByRole("button", { name: "Your places" })).not.toBeInTheDocument();
    expect(fakeMap.setView).not.toHaveBeenCalled();
  });

  it("lists the places there already, the latest first, and takes one", async () => {
    const { onUse } = await open();
    const button = screen.getByRole("button", { name: "Your places" });
    await userEvent.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    let list = within(screen.getByRole("list", { name: "Your places" }));
    expect(list.getAllByRole("button").map((b) => b.textContent)).toEqual([
      `SalreuAveiro, Portugal · 12 photos · ${dayLabel("2026-11-12")}`,
      "Unnamed place12 photos",
    ]);
    await userEvent.click(button);
    expect(screen.queryByRole("list", { name: "Your places" })).not.toBeInTheDocument();

    await userEvent.click(button);
    list = within(screen.getByRole("list", { name: "Your places" }));
    await userEvent.click(list.getByRole("button", { name: /Unnamed place/ }));
    expect(screen.queryByRole("list", { name: "Your places" })).not.toBeInTheDocument();
    expect(pin()).toBe("37.02,-7.93");
    expect(fakeMap.setView).toHaveBeenLastCalledWith([37.02, -7.93], 14);
    await userEvent.click(use());
    expect(onUse).toHaveBeenCalledExactlyOnceWith({ lat: 37.02, lon: -7.93 });
  });

  it("takes a place tapped on the map, by its name", async () => {
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Salreu" }));
    expect(pin()).toBe("40.735,-8.585");
    expect(screen.getByText("Salreu", { selector: "p" })).toBeInTheDocument();
    clickMap(40.7, -8.6); // somewhere else: not that place any more
    expect(screen.getByText("40.7000, -8.6000")).toBeInTheDocument();
  });

  it("closes the list of places when the map is tapped", async () => {
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Your places" }));
    clickMap(38, -9);
    expect(screen.queryByRole("list", { name: "Your places" })).not.toBeInTheDocument();
  });

  it("finds a place by name and puts the pin there; a region or a country only moves the map", async () => {
    const spain = makeRegion({ code: "ES", name: "Spain", country_code: "ES", country: "Spain" });
    await open(null, {
      "GET /near/regions?q=sal": {
        body: [{ region: makeRegion({ code: "ES-SA", name: "Salamanca" }), lat: 41, lon: -6 }],
      },
      "GET /near/regions?q=spain": { body: [{ region: spain, lat: 40, lon: -4 }] },
    });
    await userEvent.type(search(), "sal");
    await userEvent.click(await screen.findByRole("button", { name: /Salamanca/ }));
    expect(fakeMap.setView).toHaveBeenLastCalledWith([41, -6], 9);
    expect(pin()).toBeNull();
    expect(use()).toBeDisabled();

    await userEvent.type(search(), "spain");
    await userEvent.click(await screen.findByRole("button", { name: /Spain/ }));
    expect(fakeMap.setView).toHaveBeenLastCalledWith([40, -4], 6);

    await userEvent.type(search(), "sal");
    // Your places takes over from what was being typed.
    await userEvent.click(screen.getByRole("button", { name: "Your places" }));
    expect(search()).toHaveValue("");
    expect(screen.getByRole("list", { name: "Your places" })).toBeInTheDocument();

    await userEvent.type(search(), "sal");
    await userEvent.click(
      within(screen.getByRole("list", { name: "Places found" })).getByRole("button", { name: /Salreu/ }),
    );
    expect(pin()).toBe("40.735,-8.585");
    expect(screen.getByText("Salreu", { selector: "p" })).toBeInTheDocument();
  });

  it("waits while the spot is saved, and keeps the pin when that fails", async () => {
    const { onUse } = await open();
    const reply = deferred<void>();
    onUse.mockReturnValueOnce(reply.promise);
    clickMap(1, 2);
    await userEvent.click(use());
    expect(use()).toBeDisabled();
    reply.resolve();
    await waitFor(() => expect(use()).toBeEnabled());

    onUse.mockRejectedValueOnce(new TypeError("offline"));
    await userEvent.click(use());
    expect(await screen.findByText("Could not save the position")).toBeInTheDocument();
    expect(pin()).toBe("1,2");
    expect(use()).toBeEnabled();
  });

  it("closes without using the spot", async () => {
    const { onUse, onClose } = await open();
    clickMap(1, 2);
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await userEvent.click(screen.getByRole("button", { name: "Back" }));
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(3);
    expect(onUse).not.toHaveBeenCalled();
  });
});
