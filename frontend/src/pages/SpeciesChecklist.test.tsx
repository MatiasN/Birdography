import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { Checklist } from "@/lib/checklist";
import SpeciesList from "@/pages/SpeciesList";
import { deferred, makeRegion, makeSpecies, mockApi } from "@/test/api";
import { renderAt } from "@/test/router";

const row = (id: number, name: string, photos = 0, rare = false): Checklist["species"][number] => ({
  species: makeSpecies({ id, name_en: name, name_pt: null, scientific_name: `Avis ${id}` }),
  rare,
  photos,
  cover_photo_id: photos > 0 ? id * 10 : null,
});

const LISBON: Checklist = {
  continent: "Europe",
  region: makeRegion(),
  species: [
    row(1, "White Stork", 2),
    row(2, "Snowy Owl", 0, true),
    row(3, "Grey Heron"),
    row(4, "Sora", 1, true),
    row(5, "Robin"),
  ],
  unlisted: 0,
};
const PORTUGAL = makeRegion({ code: "PT", name: "Portugal" });

const listed = (section: string) =>
  within(screen.getByRole("region", { name: section }))
    .getAllByRole("link")
    .map((link) => link.textContent);
const open = (body: Partial<Checklist> = {}, query = "?region=PT-11") => {
  mockApi({ "GET /checklists/PT-11": { body: { ...LISBON, ...body } } });
  return renderAt(<SpeciesList />, `/species${query}`);
};
const pick = async (name: string) => userEvent.click(await screen.findByRole("radio", { name }));

describe("Species tab with a region", () => {
  it("shows its checklist, with rarities apart and not counted", async () => {
    open();
    expect(await screen.findByText("1 of 3 photographed · 1 of 2 rarities")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Region: Lisboa, Portugal" })).toBeInTheDocument();
    expect(listed("Regular species")).toEqual(["White Stork", "Grey Heron", "Robin"]);
    expect(listed("Rarities")).toEqual(["Snowy Owl", "Sora"]);
    expect(screen.getByRole("link", { name: "GBIF" })).toBeInTheDocument();
  });

  it("shows only the missing or the photographed ones, kept in the address", async () => {
    const router = open();
    await pick("Missing");
    expect(listed("Regular species")).toEqual(["Grey Heron", "Robin"]);
    expect(screen.queryByRole("region", { name: "Rarities" })).not.toBeInTheDocument();
    expect(router.state.location.search).toBe("?region=PT-11&show=missing");
    await pick("Photographed");
    expect(listed("Regular species")).toEqual(["White Stork"]);
    expect(listed("Rarities")).toEqual(["Sora"]);
    await pick("All");
    expect(router.state.location.search).toBe("?region=PT-11");
  });

  it("searches the checklist", async () => {
    open();
    const box = await screen.findByRole("searchbox", { name: "Search this checklist" });
    await userEvent.type(box, "heron");
    expect(listed("Regular species")).toEqual(["Grey Heron"]);
    await userEvent.type(box, "zzz");
    expect(screen.getByText("No species of this list matches the search.")).toBeInTheDocument();
  });

  it("finds a species by its American name, and shows the usual one", async () => {
    const heron = row(3, "Grey Heron");
    open({ species: [row(1, "White Stork"), { ...heron, species: { ...heron.species, name_en_us: "Gray Heron" } }] });
    await userEvent.type(await screen.findByRole("searchbox", { name: "Search this checklist" }), "gray heron");
    expect(listed("Regular species")).toEqual(["Grey Heron"]);
  });

  it("says so when all are photographed", async () => {
    open({ species: [row(1, "White Stork", 2)] }, "?region=PT-11&show=missing");
    expect(await screen.findByText(/every regular species of this region/)).toBeInTheDocument();
    expect(screen.getByText("1 of 1 photographed")).toBeInTheDocument();
  });

  it("says so when none are photographed", async () => {
    open({ species: [row(3, "Grey Heron")] }, "?region=PT-11&show=photographed");
    expect(await screen.findByText(/haven't photographed any species in this region/)).toBeInTheDocument();
  });

  it("says when nothing is reported there", async () => {
    open({ species: [] });
    expect(await screen.findByRole("heading", { name: "No reports from here" })).toBeInTheDocument();
  });

  it("says when the species list isn't loaded", async () => {
    open({ species: [], unlisted: 300 });
    expect(await screen.findByText(/300 species reported here, but the species list/)).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "No reports from here" })).not.toBeInTheDocument();
  });

  it("waits for the answer, and says why there is none", async () => {
    const slow = deferred();
    mockApi({ "GET /checklists/PT-11": slow.promise });
    renderAt(<SpeciesList />, "/species?region=PT-11");
    expect(screen.getByText(/The first time can take a few seconds/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Region: PT-11" })).toBeInTheDocument(); // its name isn't known yet
    slow.resolve({ status: 502, body: { detail: "GBIF can't be reached right now" } });
    expect(await screen.findByText("GBIF can't be reached right now")).toBeInTheDocument();
  });
});

const start = (routes: Parameters<typeof mockApi>[0] = {}, path = "/species") => {
  const calls = mockApi({ "GET /photos/species": { body: [] }, ...routes });
  return { calls, router: renderAt(<SpeciesList />, path) };
};
const openPicker = () => userEvent.click(screen.getByRole("button", { name: /^Region: / }));
const find = (text: string) => userEvent.type(screen.getByRole("searchbox", { name: "Search for a region" }), text);

describe("Region picker", () => {
  it("finds a country or a region by name, asking once for a word typed at once", async () => {
    const { calls, router } = start({
      "GET /checklists?q=port": { body: [PORTUGAL, makeRegion({ code: "PT-13", name: "Porto" })] },
      "GET /checklists/PT": { body: { ...LISBON, region: PORTUGAL } },
    });
    await openPicker();
    await find("port");
    expect(await screen.findByRole("button", { name: /^Porto ?Portugal$/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /^Portugal ?Europe$/ }));
    expect(router.state.location.search).toBe("?region=PT");
    expect(await screen.findByRole("button", { name: "Region: Portugal" })).toBeInTheDocument();
    expect(calls.filter(({ path }) => path.startsWith("/checklists?"))).toHaveLength(1);
  });

  it("offers the continents, keeps what is shown, and goes back to everywhere", async () => {
    const { router } = start(
      {
        "GET /checklists/PT-11": { body: LISBON },
        "GET /checklists/North%20America": { body: { ...LISBON, continent: "North America", region: null } },
      },
      "/species?region=PT-11&show=missing",
    );
    await openPicker();
    expect(screen.getByRole("button", { name: "Europe" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "North America" }));
    expect(router.state.location.search).toBe("?region=North+America&show=missing");
    expect(await screen.findByRole("button", { name: "Region: North America" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Clear the region filter" }));
    expect(router.state.location.search).toBe("");
    expect(await screen.findByRole("heading", { name: "No species yet." })).toBeInTheDocument();
  });

  it("says when nothing is found, or the search failed", async () => {
    start({ "GET /checklists?q=xy": { body: [] }, "GET /checklists?q=xyz": { status: 500 } });
    await openPicker();
    await find("xy");
    expect(await screen.findByText("No country or region with this name")).toBeInTheDocument();
    await find("z");
    await waitFor(() => expect(screen.getByText("Could not search the regions")).toBeInTheDocument());
  });
});
