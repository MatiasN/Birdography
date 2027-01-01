import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { SpeciesCount } from "@/api";
import SpeciesList from "@/pages/SpeciesList";
import { makeSpecies, mockApi } from "@/test/api";
import { renderAt } from "@/test/router";

const entry = (id: number, en: string | null, pt: string, rest: Partial<SpeciesCount> = {}): SpeciesCount => ({
  species: makeSpecies({ id, name_en: en, name_pt: pt, scientific_name: `Avis ${id}` }),
  photos: 1,
  cover_photo_id: id * 10,
  first_day: null,
  last_day: null,
  ...rest,
});

const LIST = [
  entry(1, "White Stork", "Cegonha-branca", { photos: 2, last_day: "2026-05-01" }),
  entry(2, "Grey Heron", "Garça-real", { photos: 7, last_day: "2025-01-01" }),
  entry(3, null, "Andorinhão-pálido"),
  entry(4, "European Robin", "Pisco-de-peito-ruivo", { photos: 7, last_day: "2026-11-30" }),
];

const cards = () => screen.getAllByRole("link").map((link) => link.textContent);
const names = () => cards().map((text) => /Stork|Heron|Robin|Andorinhão/.exec(text)?.[0]);
const search = () => screen.getByRole("searchbox", { name: "Search your species" });

describe("Species tab", () => {
  it("lists the photographed species with their newest photo, each linking to its page", async () => {
    mockApi({ "GET /photos/species": { body: LIST } });
    renderAt(<SpeciesList />, "/species");
    const stork = await screen.findByRole("link", { name: /White Stork/ });
    expect(stork).toHaveAttribute("href", "/species/1");
    expect(within(stork).getByText("2 photos")).toBeInTheDocument();
    expect(stork.querySelector("img")).toHaveAttribute("src", "/api/photos/10/file?kind=thumbnail&v=2");
    expect(screen.getByText("4 species photographed")).toBeInTheDocument();
  });

  it("orders them as a field guide, by the latest photo or by the number of photos", async () => {
    mockApi({ "GET /photos/species": { body: LIST } });
    renderAt(<SpeciesList />, "/species");
    await screen.findByRole("link", { name: /White Stork/ });
    expect(names()).toEqual(["Stork", "Heron", "Andorinhão", "Robin"]);
    await userEvent.click(screen.getByRole("radio", { name: "Latest" }));
    expect(names()).toEqual(["Robin", "Stork", "Heron", "Andorinhão"]); // without a date: last
    await userEvent.click(screen.getByRole("radio", { name: "Most photos" }));
    expect(names()).toEqual(["Heron", "Robin", "Stork", "Andorinhão"]);
  });

  it("searches the names in all three languages, whatever the case, accents and hyphens", async () => {
    mockApi({ "GET /photos/species": { body: LIST } });
    renderAt(<SpeciesList />, "/species");
    await screen.findByRole("link", { name: /White Stork/ });
    for (const [text, found] of [
      ["garca real", /Heron/],
      ["ANDORINHAO", /Andorinhão/],
      ["avis 4", /Robin/],
      ["stork ", /Stork/],
    ] as const) {
      await userEvent.clear(search());
      await userEvent.type(search(), text);
      expect(cards()).toEqual([expect.stringMatching(found)]);
    }
    await userEvent.type(search(), "zzz");
    expect(screen.getByRole("heading", { name: "No species of yours matches" })).toBeInTheDocument();
  });

  it("finds a species by its American name", async () => {
    const [stork, heron] = LIST;
    const american = { ...heron, species: { ...heron.species, name_en_us: "Gray Heron" } };
    mockApi({ "GET /photos/species": { body: [stork, american] } });
    renderAt(<SpeciesList />, "/species");
    await screen.findByRole("link", { name: /White Stork/ });
    await userEvent.type(search(), "gray");
    expect(cards()).toEqual([expect.stringMatching(/Grey Heron/)]);
  });

  it("explains itself while there are none", async () => {
    mockApi({ "GET /photos/species": { body: [] } });
    renderAt(<SpeciesList />, "/species");
    expect(await screen.findByRole("heading", { name: "No species yet." })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Upload photos" })).toHaveAttribute("href", "/upload");
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
  });

  it("says when they can't be loaded", async () => {
    mockApi({ "GET /photos/species": { status: 500, body: {} } });
    renderAt(<SpeciesList />, "/species");
    expect(await screen.findByText("Could not load your species")).toBeInTheDocument();
  });
});
