import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MONTHS, RADII, type Likely, type Near, type Sighting } from "@/lib/near";
import NearMe from "@/pages/NearMe";
import {
  deferred,
  makeLikely,
  makePlace,
  makeRegion,
  makeSighting,
  makeSpecies,
  mockApi,
  type Routes,
} from "@/test/api";
import { clickMap, dragPin, fakeMap } from "@/test/leaflet";

vi.mock("react-leaflet", () => import("@/test/leaflet"));

const FARO = "/near-me?lat=37.02&lon=-7.93&view=lately";
const NEAR = "GET /near?lat=37.02&lon=-7.93&radius=2&days=14";
const HERON = makeSighting({ photos: 2, cover_photo_id: 9, distance_km: 0.4, count: 1 });
const HOOPOE = makeSighting({
  species: makeSpecies({ id: 3, scientific_name: "Upupa epops", name_en: "Eurasian Hoopoe", name_pt: "Poupa" }),
  lat: 37.1,
  lon: -8,
  distance_km: 11.2,
  count: null,
  hotspot: null,
  hotspot_id: null,
});
const THIS_MONTH = new Date().getMonth() + 1;
const USUAL_PATH = "/near/likely?lat=37.02&lon=-7.93";
const USUAL = `GET ${USUAL_PATH}&radius=2&month=${THIS_MONTH}`;
const BLACKBIRD = makeLikely({
  species: makeSpecies({ id: 5, scientific_name: "Turdus merula", name_en: "Common Blackbird", name_pt: "Melro" }),
  photos: 1,
  cover_photo_id: 12,
});
const KITE = makeLikely({
  species: makeSpecies({ id: 6, scientific_name: "Milvus milvus", name_en: "Red Kite", name_pt: "Milhafre-real" }),
  likely: "possible",
});
const SNIPE = makeLikely({
  species: makeSpecies({ id: 7, scientific_name: "Lymnocryptes minimus", name_en: "Jack Snipe", name_pt: "Narceja" }),
  likely: "possible",
});
const place = (id: number, name: string | null, rest = {}) => ({
  location: makePlace({ id, name, ...rest }),
  photos: 1,
  species: 1,
  cover_photo_id: 1,
  first_day: null,
  last_day: null,
});

function open(path = "/near-me", extra: Routes = {}) {
  const calls = mockApi({
    "GET /photos/locations": { body: [] },
    "GET /near/sources": { body: { live: true } },
    [NEAR]: { body: [HERON, HOOPOE] },
    [USUAL]: { body: { species: [BLACKBIRD, KITE, SNIPE], unlisted: 0 } satisfies Likely },
    ...extra,
  });
  const router = createMemoryRouter([{ path: "/near-me", element: <NearMe /> }], { initialEntries: [path] });
  render(<RouterProvider router={router} />);
  return { calls, router, search: () => router.state.location.search };
}

const rows = () => within(screen.getByRole("list", { name: "Species reported" })).queryAllByRole("listitem");
const loaded = (count: number) => waitFor(() => expect(rows()).toHaveLength(count));

/** The names under one of the headings, such as "Likely". */
const names = (region: string) =>
  within(screen.getByRole("region", { name: region }))
    .getAllByRole("listitem")
    .map((row) => within(row).getByRole("link").textContent);

/** The browser's geolocation, answering with a position or an error code; and a page that may ask for it. */
function geolocation(answer: { lat: number; lon: number } | { code: number }, secure = true) {
  const unknown = { accuracy: 10, altitude: null, altitudeAccuracy: null, heading: null, speed: null };
  const getCurrentPosition = vi.fn<Geolocation["getCurrentPosition"]>((found, failed) => {
    if ("code" in answer) {
      failed?.({ ...answer, message: "", PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 });
      return;
    }
    const coords = { latitude: answer.lat, longitude: answer.lon, ...unknown, toJSON: () => undefined };
    found({ coords, timestamp: 0, toJSON: () => undefined });
  });
  vi.stubGlobal("isSecureContext", secure);
  // jsdom has none, so there is nothing to put back.
  Object.defineProperty(navigator, "geolocation", { value: { getCurrentPosition }, configurable: true });
  return getCurrentPosition;
}

const slider = () => screen.getByRole("slider", { name: "Distance" });
/** Moves the slider there, as one step of a drag. */
const slide = (radius: Near["radius"]) => fireEvent.change(slider(), { target: { value: RADII.indexOf(radius) } });

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

describe("Near me: seen lately", () => {
  beforeEach(() => void geolocation({ lat: 37.0194, lon: -7.9304 }));

  it("asks for nothing until there is a position", async () => {
    const { calls } = open();
    expect(screen.getByRole("heading", { name: "What's around you" })).toBeInTheDocument();
    expect(screen.queryByTestId("circle")).not.toBeInTheDocument();
    await waitFor(() => expect(calls.map((c) => c.path).toSorted()).toEqual(["/near/sources", "/photos/locations"]));
  });

  it("lists what was reported, each marked as photographed or not yet", async () => {
    open(FARO);
    expect(screen.getByText("Asking eBird…")).toBeInTheDocument();
    await loaded(2);
    const [heron, hoopoe] = rows();
    expect(within(heron).getByRole("link", { name: "Grey Heron" })).toHaveAttribute("href", "/species/1");
    expect(heron).toHaveTextContent("2 photos");
    expect(heron).toHaveTextContent(/under 1 km · 1 bird · Ludo/);
    expect(within(heron).getByRole("link", { name: "Ludo" })).toHaveAttribute(
      "href",
      "https://ebird.org/hotspot/L1024482",
    );
    expect(heron.querySelector("img")).toHaveAttribute("src", expect.stringContaining("/photos/9/"));
    expect(hoopoe).toHaveTextContent("Not yet");
    expect(hoopoe).toHaveTextContent(/11 km$/); // no count, and nothing about a spot that isn't public
    expect(hoopoe.querySelector("img")).toBeNull();
    expect(screen.getByText("2 species in 14 days · 1 missing")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "eBird.org" })).toHaveAttribute("href", "https://ebird.org");
  });

  it("maps the area and its spots, amber where a species is still to photograph", async () => {
    open(FARO);
    await loaded(2);
    expect(screen.getByTestId("circle")).toHaveAttribute("data-radius", "2000");
    const [ludo, other] = screen.getAllByTestId("marker");
    expect(ludo).toHaveTextContent("Ludo: 1 species");
    expect(other).toHaveTextContent("Not a hotspot: 1 species, 1 to photograph");
    expect(ludo.dataset.color).not.toBe(other.dataset.color);
  });

  it("keeps the distance, the days, the filter and the order in the address", async () => {
    const { calls, search } = open(FARO, {
      "GET /near?lat=37.02&lon=-7.93&radius=10&days=14": { body: [HERON, HOOPOE] },
      "GET /near?lat=37.02&lon=-7.93&radius=2&days=7": { body: [HERON, HOOPOE] },
      "GET /near?lat=37.02&lon=-7.93&radius=10&days=7": {
        body: [HERON, { ...HOOPOE, seen_on: "2026-12-24" }] satisfies Sighting[],
      },
    });
    await loaded(2);
    slide(10);
    await userEvent.click(screen.getByRole("radio", { name: "7 d" }));
    await waitFor(() => expect(calls.at(-1)?.path).toMatch(/radius=10&days=7$/));
    await userEvent.click(screen.getByRole("button", { name: /^Nearest first/ }));
    await waitFor(() => expect(rows()[0]).toHaveTextContent("Eurasian Hoopoe"));
    await userEvent.click(screen.getByRole("button", { name: /^Latest first/ }));
    expect(rows()[0]).toHaveTextContent("Grey Heron");
    await userEvent.click(screen.getByRole("button", { name: /^Nearest first/ }));
    await userEvent.click(screen.getByRole("radio", { name: "Missing" }));
    await loaded(1);
    expect(screen.getAllByTestId("marker")).toHaveLength(1);
    expect(search()).toBe("?lat=37.02&lon=-7.93&view=lately&radius=10&days=7&show=missing&order=latest");
  });

  it("says when a filter leaves nothing, or nothing was reported", async () => {
    open(`${FARO}&show=missing`, { [NEAR]: { body: [HERON] } });
    expect(await screen.findByText(/photographed every species reported here/)).toBeInTheDocument();
  });

  it("says when none of them is photographed", async () => {
    open(`${FARO}&show=photographed`, { [NEAR]: { body: [HOOPOE] } });
    expect(await screen.findByText(/haven't photographed any of the species/)).toBeInTheDocument();
  });

  it("says when nothing was reported", async () => {
    open(FARO, { [NEAR]: { body: [] } });
    expect(await screen.findByText(/Nobody reported a bird/)).toBeInTheDocument();
  });

  it.each([
    ["has no live sightings", { body: { live: false } }],
    ["doesn't say", { status: 500 }],
  ])("shows what is usual instead when the server %s, and never asks for sightings", async (_, answer) => {
    const { calls } = open(FARO, { "GET /near/sources": answer });
    expect(await screen.findByRole("link", { name: "Common Blackbird" })).toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: "Seen lately" })).not.toBeInTheDocument();
    expect(document.body).not.toHaveTextContent("eBird.org");
    expect(calls.map((c) => c.path)).not.toContainEqual(expect.stringMatching(/^\/near\?/));
  });

  it("shows why eBird can't answer", async () => {
    open(FARO, { [NEAR]: { status: 502, body: { detail: "eBird can't be reached right now" } } });
    expect(await screen.findByRole("alert")).toHaveTextContent("eBird can't be reached right now");
  });

  it("shows eBird's names when the species list isn't loaded, without links", async () => {
    const species = { ...HERON.species, id: null, name_pt: null };
    open(FARO, { [NEAR]: { body: [{ ...HERON, species, photos: 0, cover_photo_id: null }] } });
    await loaded(1);
    expect(within(rows()[0]).queryByRole("link", { name: "Grey Heron" })).not.toBeInTheDocument();
    expect(screen.getByText(/species list isn't loaded/)).toBeInTheDocument();
  });

  it("drops an answer to a question no longer asked", async () => {
    const slow = deferred();
    const failing = deferred();
    const { calls } = open(FARO, {
      [NEAR]: slow.promise,
      "GET /near?lat=37.02&lon=-7.93&radius=10&days=14": failing.promise,
      "GET /near?lat=37.02&lon=-7.93&radius=50&days=14": { body: [HOOPOE] },
    });
    await screen.findByRole("radio", { name: "Seen lately" });
    slide(10);
    await waitFor(() => expect(calls.map((c) => c.path)).toContainEqual(expect.stringContaining("radius=10")));
    slide(50);
    await loaded(1);
    slow.resolve({ body: [HERON, HOOPOE] });
    failing.resolve({ status: 502, body: { detail: "Too late" } });
    await pause(20);
    expect(rows()).toHaveLength(1);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("Near me: usual species", () => {
  const HERE = "/near-me?lat=37.02&lon=-7.93";

  it("lists them by how likely they are, each marked as photographed or not yet", async () => {
    open(HERE);
    expect(screen.getByText("Looking up what is usual here…")).toBeInTheDocument();
    const link = await screen.findByRole("link", { name: "Common Blackbird" });
    expect(link).toHaveAttribute("href", "/species/5");
    expect(names("Very likely")).toEqual(["Common Blackbird"]);
    expect(names("Possible")).toEqual(["Red Kite", "Jack Snipe"]);
    expect(screen.queryByRole("region", { name: "Likely" })).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Very likely" })).toHaveTextContent("1 photo");
    expect(screen.getByRole("region", { name: "Possible" })).toHaveTextContent("Not yet");
    expect(screen.getByText(`3 species in ${MONTHS[THIS_MONTH - 1]} · 2 missing`)).toBeInTheDocument();
    expect(screen.getByTestId("circle")).toBeInTheDocument();
    expect(screen.queryByTestId("marker")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "GBIF" })).toHaveAttribute("href", "https://doi.org/10.15468/aomfnb");
  });

  it("looks at another month, distance or view, all kept in the address", async () => {
    const other = (THIS_MONTH % 12) + 1;
    const { search } = open(HERE, {
      [`GET ${USUAL_PATH}&radius=2&month=${other}`]: { body: { species: [KITE], unlisted: 0 } },
      [`GET ${USUAL_PATH}&radius=50&month=${other}`]: { body: { species: [SNIPE], unlisted: 0 } },
      "GET /near?lat=37.02&lon=-7.93&radius=50&days=14": { body: [HOOPOE] },
    });
    await screen.findByRole("link", { name: "Common Blackbird" });
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Month" }), MONTHS[other - 1]);
    expect(await screen.findByText(`1 species in ${MONTHS[other - 1]} · 1 missing`)).toBeInTheDocument();
    slide(50);
    await screen.findByRole("link", { name: "Jack Snipe" });
    await userEvent.click(screen.getByRole("radio", { name: "Seen lately" }));
    await loaded(1);
    expect(search()).toBe(`?lat=37.02&lon=-7.93&view=lately&radius=50&month=${other}`);
  });

  it("leaves only the missing or the photographed ones", async () => {
    open(HERE);
    await screen.findByRole("link", { name: "Common Blackbird" });
    await userEvent.click(screen.getByRole("radio", { name: "Missing" }));
    expect(screen.queryByRole("link", { name: "Common Blackbird" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("radio", { name: "Photographed" }));
    expect(names("Very likely")).toEqual(["Common Blackbird"]);
    expect(screen.queryByRole("region", { name: "Possible" })).not.toBeInTheDocument();
  });

  it.each([
    ["missing", BLACKBIRD, /photographed every species usually found here/],
    ["photographed", KITE, /haven't photographed any of the species usually found/],
  ])("says when the %s filter leaves nothing", async (show, row, says) => {
    open(`${HERE}&show=${show}`, { [USUAL]: { body: { species: [row], unlisted: 0 } } });
    expect(await screen.findByText(says)).toBeInTheDocument();
  });

  it.each([
    [1, "1 more reported here isn't in the species list."],
    [2, "2 more reported here aren't in the species list."],
  ])("counts those the species list doesn't have (%i)", async (unlisted, says) => {
    open(HERE, { [USUAL]: { body: { species: [KITE], unlisted } } });
    expect(await screen.findByText(says)).toBeInTheDocument();
  });

  it("says when the species list isn't loaded", async () => {
    open(HERE, { [USUAL]: { body: { species: [], unlisted: 270 } } });
    expect(await screen.findByText(/270 species reported here, but the species list isn't loaded/)).toBeInTheDocument();
    expect(screen.queryByText("Nothing to show here")).not.toBeInTheDocument();
  });

  it("shows why GBIF can't answer", async () => {
    open(HERE, { [USUAL]: { status: 502, body: { detail: "GBIF can't be reached right now" } } });
    expect(await screen.findByRole("alert")).toHaveTextContent("GBIF can't be reached right now");
  });
});

const usual = (radius: number) => `GET ${USUAL_PATH}&radius=${radius}&month=${THIS_MONTH}`;
const distancesAsked = (calls: { path: string }[]) =>
  calls.filter(({ path }) => path.startsWith("/near/likely")).map(({ path }) => /radius=(\d+)/.exec(path)?.[1]);
const circle = () => screen.getByTestId("circle").dataset.radius;

describe("Near me: the distance", () => {
  const HERE = "/near-me?lat=37.02&lon=-7.93";

  it("opens at 2 km, and says the distance", async () => {
    open(HERE);
    await screen.findByRole("link", { name: "Common Blackbird" });
    expect(screen.getByText("Within 2 km")).toBeInTheDocument();
    expect(slider()).toHaveAttribute("aria-valuetext", "2 km");
  });

  it("follows the slider at once, and asks when it rests, as one step back", async () => {
    const { calls, router, search } = open(HERE, { [usual(5)]: { body: { species: [KITE], unlisted: 0 } } });
    await screen.findByRole("link", { name: "Common Blackbird" });
    slide(3);
    slide(4);
    slide(5);
    expect(screen.getByText("Within 5 km")).toBeInTheDocument();
    expect(circle()).toBe("5000");
    expect(screen.getByRole("link", { name: "Common Blackbird" })).toBeInTheDocument(); // the list waits
    await waitFor(() => expect(screen.queryByRole("link", { name: "Common Blackbird" })).not.toBeInTheDocument());
    await screen.findByRole("link", { name: "Red Kite" });
    expect(distancesAsked(calls)).toEqual(["2", "5"]);
    expect(search()).toBe("?lat=37.02&lon=-7.93&radius=5");
    await act(() => router.navigate(-1));
    await screen.findByRole("link", { name: "Common Blackbird" });
    expect(circle()).toBe("2000");
  });

  it("asks nothing when it comes back to where it was", async () => {
    const { calls } = open(HERE);
    await screen.findByRole("link", { name: "Common Blackbird" });
    slide(3);
    slide(2);
    await pause(450);
    expect(distancesAsked(calls)).toEqual(["2"]);
  });

  it("fits the map to the circle, without making another map", () => {
    fakeMap.reset();
    open(HERE);
    const map = screen.getByTestId("map");
    expect(fakeMap.fitBounds).toHaveBeenCalledTimes(1);
    slide(50);
    expect(fakeMap.fitBounds).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId("map")).toBe(map);
  });

  it("lists without levels where there are few reports, and offers to look further", async () => {
    const few = [BLACKBIRD, KITE].map((row) => ({ ...row, likely: null }));
    const { search } = open(HERE, {
      "GET /near/sources": { body: { live: false } },
      [usual(2)]: { body: { species: few, unlisted: 0 } satisfies Likely },
      [usual(3)]: { body: { species: [SNIPE], unlisted: 0 } },
    });
    const list = await screen.findByRole("list", { name: "Species usually found" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(2);
    expect(screen.queryByRole("region")).not.toBeInTheDocument();
    expect(screen.getByText("Few reports within 2 km, so this can't say how likely each is.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Feeling lucky?" }));
    expect(screen.getByRole("region", { name: "Feeling lucky" })).toHaveTextContent(/Red Kite/);
    expect(screen.getByRole("region", { name: "Feeling lucky" })).not.toHaveTextContent(/Possible|likely/i);
    await userEvent.click(screen.getByRole("button", { name: "Feeling lucky?" })); // closes it
    await userEvent.click(screen.getByRole("button", { name: "Try 3 km" }));
    await screen.findByRole("link", { name: "Jack Snipe" });
    expect(search()).toContain("radius=3");
    expect(screen.queryByText(/Few reports/)).not.toBeInTheDocument();
  });

  it("offers to look further where there are no reports, up to the last distance", async () => {
    const nothing = { body: { species: [], unlisted: 0 } };
    open(`${HERE}&radius=40`, { [usual(40)]: nothing, [usual(50)]: nothing });
    await userEvent.click(await screen.findByRole("button", { name: "Try 50 km" }));
    await waitFor(() => expect(screen.getByText("Within 50 km")).toBeInTheDocument());
    await screen.findByText(/No reports from this area/);
    expect(screen.queryByRole("button", { name: /^Try/ })).not.toBeInTheDocument();
  });
});

const button = () => screen.findByRole("button", { name: "Feeling lucky?" });
const card = () => screen.getByRole("region", { name: "Feeling lucky" });
const sightingsAsked = (calls: { path: string }[]) => calls.filter(({ path }) => path.startsWith("/near?"));
const which = async (name: string) => userEvent.click(await within(card()).findByRole("radio", { name }));

describe("Feeling lucky?", () => {
  const HERE = "/near-me?lat=37.02&lon=-7.93";
  const KITE_SEEN = makeSighting({ species: KITE.species, photos: 0, distance_km: 4.2, count: 2 });

  it("picks the most reported missing species, whatever the filter, and where it was last seen", async () => {
    const { calls } = open(`${HERE}&show=photographed`, { [NEAR]: { body: [HERON, KITE_SEEN] } });
    const lucky = await button();
    await screen.findByRole("radio", { name: "Seen lately" });
    expect(lucky).toHaveAttribute("aria-expanded", "false");
    expect(sightingsAsked(calls)).toHaveLength(0); // eBird is asked only when wanted
    await userEvent.click(lucky);
    expect(within(card()).getByRole("link", { name: "Red Kite" })).toHaveAttribute("href", "/species/6");
    expect(card()).toHaveTextContent(`the most reported here in ${MONTHS[THIS_MONTH - 1]}`);
    expect(card()).toHaveTextContent("Possible");
    expect(card()).not.toHaveTextContent("Jack Snipe");
    expect(await within(card()).findByRole("link", { name: "Ludo" })).toBeInTheDocument();
    expect(card()).toHaveTextContent(/Last reported .* km · 2 birds · Ludo, according to eBird\.org\./);
    await userEvent.click(lucky);
    expect(screen.queryByRole("region", { name: "Feeling lucky" })).not.toBeInTheDocument();
  });

  const NEAREST = "GET /near/nearest?species_id=6&lat=37.02&lon=-7.93&radius=2&days=14";

  it("shows the nearest sighting instead, when asked", async () => {
    const slow = deferred();
    const { calls } = open(HERE, { [NEAR]: { body: [KITE_SEEN] }, [NEAREST]: slow.promise });
    await screen.findByRole("radio", { name: "Seen lately" });
    await userEvent.click(await button());
    expect(await within(card()).findByRole("radio", { name: "Latest" })).toBeChecked();
    expect(calls.some(({ path }) => path.startsWith("/near/nearest"))).toBe(false); // one more question to eBird
    await which("Nearest");
    expect(card()).toHaveTextContent("Asking eBird where it was seen lately…");
    expect(card()).not.toHaveTextContent("Last reported");
    slow.resolve({ body: { ...KITE_SEEN, hotspot: "Quinta", distance_km: 1.3 } });
    expect(await within(card()).findByRole("link", { name: "Quinta" })).toBeInTheDocument();
    expect(card()).toHaveTextContent(/Nearest report: .* · Quinta, according to eBird\.org\./);
    await which("Latest");
    expect(card()).toHaveTextContent(/Last reported .* · Ludo, according to/);
  });

  it("says why it can't tell the nearest, and still has the latest", async () => {
    open(HERE, { [NEAR]: { body: [KITE_SEEN] }, [NEAREST]: { status: 502, body: { detail: "eBird is away" } } });
    await screen.findByRole("radio", { name: "Seen lately" });
    await userEvent.click(await button());
    await which("Nearest");
    expect(await within(card()).findByRole("alert")).toHaveTextContent("eBird is away");
    expect(card()).not.toHaveTextContent("according to");
    await which("Latest");
    expect(card()).toHaveTextContent("Last reported");
    expect(within(card()).queryByRole("alert")).not.toBeInTheDocument();
  });

  it("keeps its pick when it wasn't seen lately", async () => {
    const slow = deferred();
    open(HERE, { [NEAR]: slow.promise });
    await screen.findByRole("radio", { name: "Seen lately" });
    await userEvent.click(await button());
    expect(card()).toHaveTextContent("Asking eBird where it was seen lately…");
    slow.resolve({ body: [HOOPOE] });
    await waitFor(() => expect(card()).toHaveTextContent("Not reported here in the last 14 days, according to"));
    expect(card()).not.toHaveTextContent("Asking eBird");
    expect(within(card()).queryByRole("radio")).not.toBeInTheDocument(); // nothing to choose from
    expect(within(card()).getByRole("link", { name: "Red Kite" })).toBeInTheDocument();
  });

  it("keeps its pick when eBird can't answer, and says why", async () => {
    open(HERE, { [NEAR]: { status: 502, body: { detail: "eBird can't be reached right now" } } });
    await screen.findByRole("radio", { name: "Seen lately" });
    await userEvent.click(await button());
    expect(await within(card()).findByRole("alert")).toHaveTextContent("eBird can't be reached right now");
    expect(within(card()).getByRole("link", { name: "Red Kite" })).toBeInTheDocument();
  });

  it("asks eBird nothing about another month", async () => {
    const other = (THIS_MONTH % 12) + 1;
    const { calls } = open(`${HERE}&month=${other}`, {
      [`GET ${USUAL_PATH}&radius=2&month=${other}`]: { body: { species: [SNIPE], unlisted: 0 } },
    });
    await screen.findByRole("radio", { name: "Seen lately" });
    await userEvent.click(await button());
    expect(card()).toHaveTextContent(`the most reported here in ${MONTHS[other - 1]}`);
    expect(card()).not.toHaveTextContent("eBird");
    expect(sightingsAsked(calls)).toHaveLength(0);
  });

  it("works without live sightings", async () => {
    const { calls } = open(HERE, { "GET /near/sources": { body: { live: false } } });
    await userEvent.click(await button());
    expect(within(card()).getByRole("link", { name: "Red Kite" })).toBeInTheDocument();
    expect(card()).not.toHaveTextContent("eBird");
    expect(sightingsAsked(calls)).toHaveLength(0);
  });

  it("isn't offered when nothing is missing", async () => {
    open(HERE, { [USUAL]: { body: { species: [BLACKBIRD], unlisted: 0 } } });
    await screen.findByRole("link", { name: "Common Blackbird" });
    expect(screen.queryByRole("button", { name: "Feeling lucky?" })).not.toBeInTheDocument();
  });
});

describe("choosing where to look", () => {
  it("looks around the user's position, to about a kilometre", async () => {
    geolocation({ lat: 37.0194, lon: -7.9304 });
    const { search } = open();
    await userEvent.click(screen.getByRole("button", { name: "Use my position" }));
    await screen.findByRole("link", { name: "Common Blackbird" });
    expect(search()).toBe("?lat=37.02&lon=-7.93");
  });

  it("waits for the device, one question at a time", async () => {
    geolocation({ lat: 0, lon: 0 }).mockImplementation(() => undefined);
    open();
    await userEvent.click(screen.getByRole("button", { name: "Use my position" }));
    expect(screen.getByRole("button", { name: "Finding you…" })).toBeDisabled();
  });

  it.each([
    [1, "didn't share your position"],
    [2, "doesn't know where it is"],
    [3, "took too long"],
  ])("explains a position that can't be had (%i)", async (code, says) => {
    geolocation({ code });
    open();
    await userEvent.click(screen.getByRole("button", { name: "Use my position" }));
    expect(screen.getByRole("alert")).toHaveTextContent(says);
    expect(screen.getByRole("button", { name: "Use my position" })).toBeEnabled();
  });

  it("explains that a browser won't tell a site without HTTPS", async () => {
    const asked = geolocation({ lat: 37, lon: -8 }, false);
    open();
    await userEvent.click(screen.getByRole("button", { name: "Use my position" }));
    expect(screen.getByRole("alert")).toHaveTextContent("served over HTTPS");
    expect(asked).not.toHaveBeenCalled();
  });

  it("looks around a click on the map, also past the date line", async () => {
    const { search } = open("/near-me", {
      [`GET /near/likely?lat=-17.5&lon=179&radius=2&month=${THIS_MONTH}`]: { body: { species: [], unlisted: 0 } },
    });
    clickMap(-17.5, -181);
    await screen.findByText(/No reports from this area/);
    expect(search()).toBe("?lat=-17.5&lon=179");
  });

  it("has a pin at the spot looked at, and none before there is one", async () => {
    const { search } = open();
    expect(screen.queryByTestId("map-marker")).not.toBeInTheDocument();
    expect(screen.getByText(/^Click or tap the map to look/)).toBeInTheDocument();
    clickMap(37.0194, -7.9304);
    await screen.findByRole("link", { name: "Common Blackbird" });
    expect(screen.getByTestId("map-marker")).toHaveAttribute("data-position", "37.02,-7.93");
    expect(screen.getByText(/^Click or tap the map, or drag the pin, to look/)).toBeInTheDocument();
    await userEvent.click(screen.getByTestId("map-marker"));
    expect(search()).toBe("?lat=37.02&lon=-7.93");
  });

  it("looks around where the pin is dropped, keeping the rest, also past the date line", async () => {
    const month = (THIS_MONTH % 12) + 1; // not the usual one, so the address says it
    const { search } = open(`/near-me?lat=-17.5&lon=179&radius=10&month=${month}`, {
      [`GET /near/likely?lat=-17.5&lon=179&radius=10&month=${month}`]: { body: { species: [KITE], unlisted: 0 } },
      [`GET /near/likely?lat=-17.2&lon=-179.5&radius=10&month=${month}`]: {
        body: { species: [BLACKBIRD], unlisted: 0 },
      },
    });
    await screen.findByRole("link", { name: "Red Kite" });
    dragPin(-17.2, 180.5);
    await screen.findByRole("link", { name: "Common Blackbird" });
    expect(search()).toBe(`?lat=-17.2&lon=-179.5&radius=10&month=${month}`);
    expect(screen.getByTestId("map-marker")).toHaveAttribute("data-position", "-17.2,-179.5");
    expect(screen.getByTestId("circle")).toHaveAttribute("data-center", "-17.2,-179.5");
  });

  it("finds the user's places, and the regions and towns of the world", async () => {
    const faro = makeRegion({ code: "PT-08", name: "Faro" });
    const { search } = open("/near-me", {
      "GET /photos/locations": {
        body: [
          place(1, "Praia de Faro", { region: faro, lat: 37.02, lon: -7.93 }),
          place(2, "Farol", { region: null }),
          place(3, null),
          place(4, "Salreu"),
        ],
      },
      "GET /near/regions?q=faro": {
        body: [
          { region: faro, lat: 37.2, lon: -8.1 },
          {
            region: makeRegion({ code: "FO", name: "Faroe Islands", country_code: "FO", country: "Faroe Islands" }),
            lat: 62,
            lon: -7,
          },
        ],
      },
      "GET /near/towns?q=faro": {
        body: [
          { name: "Faro", region: faro, lat: 37.019, lon: -7.932 },
          { name: "Faro", region: null, lat: 1, lon: 2 },
        ],
      },
    });
    const box = screen.getByRole("searchbox", { name: "Search for a place" });
    await userEvent.type(box, "faro");
    const found = within(await screen.findByRole("list", { name: "Places found" }));
    await waitFor(() =>
      expect(found.getAllByRole("button").map((b) => b.textContent)).toEqual([
        "Praia de FaroYour place · Faro, Portugal",
        "FarolYour place",
        "FaroPortugal",
        "Faroe IslandsEurope",
        "FaroTown · Faro, Portugal",
        "FaroTown",
      ]),
    );
    await userEvent.click(found.getByRole("button", { name: /Praia de Faro/ }));
    expect(search()).toBe("?lat=37.02&lon=-7.93");
    expect(box).toHaveValue("");
    expect(screen.queryByRole("list", { name: "Places found" })).not.toBeInTheDocument();
  });

  it("points at the map when nothing has that name, also when the search fails", async () => {
    open("/near-me", {
      "GET /photos/locations": { status: 500 },
      "GET /near/regions?q=xy": { body: [] },
      "GET /near/towns?q=xy": { body: [] },
      "GET /near/regions?q=xyz": { status: 500 },
      "GET /near/towns?q=xyz": { status: 500 },
    });
    const box = screen.getByRole("searchbox", { name: "Search for a place" });
    await userEvent.type(box, "xy");
    expect(await screen.findByText(/tap it on the map/)).toBeInTheDocument();
    await userEvent.type(box, "z");
    expect(screen.queryByText(/tap it on the map/)).not.toBeInTheDocument();
    expect(await screen.findByText(/tap it on the map/)).toBeInTheDocument();
  });

  it("still shows the towns when the regions can't be searched", async () => {
    const { search } = open("/near-me", {
      "GET /near/regions?q=salreu": { status: 500 },
      "GET /near/towns?q=salreu": {
        body: [{ name: "Salreu", region: makeRegion({ code: "PT-01", name: "Aveiro" }), lat: 40.74, lon: -8.557 }],
      },
    });
    await userEvent.type(screen.getByRole("searchbox", { name: "Search for a place" }), "salreu");
    await userEvent.click(await screen.findByRole("button", { name: /^Salreu/ }));
    expect(search()).toBe("?lat=40.74&lon=-8.56");
  });

  it("drops a search the user has typed past", async () => {
    const slow = deferred();
    const failing = deferred();
    open("/near-me", {
      "GET /near/regions?q=po": slow.promise,
      "GET /near/towns?q=po": { body: [] },
      "GET /near/towns?q=por": { body: [] },
      "GET /near/towns?q=port": { body: [] },
      "GET /near/regions?q=por": failing.promise,
      "GET /near/regions?q=port": { body: [{ region: makeRegion({ name: "Porto" }), lat: 41, lon: -8 }] },
    });
    const box = screen.getByRole("searchbox", { name: "Search for a place" });
    await userEvent.type(box, "po");
    await pause(300);
    await userEvent.type(box, "r");
    await pause(300);
    await userEvent.type(box, "t");
    await screen.findByRole("button", { name: /Porto/ });
    slow.resolve({ body: [] });
    failing.resolve({ status: 500 });
    await pause(20);
    expect(screen.getByRole("button", { name: /Porto/ })).toBeInTheDocument();
  });
});
