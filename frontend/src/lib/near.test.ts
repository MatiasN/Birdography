import { describe, expect, it } from "vitest";
import { agoLabel, defaults, listed, readNear, spots, writeNear } from "@/lib/near";
import { makeSighting } from "@/test/api";

const DEFAULTS = defaults();
const read = (search: string) => readNear(new URLSearchParams(search));

describe("Near me in the URL", () => {
  it("reads and writes everything that differs from the usual", () => {
    const near = {
      position: { lat: 37.02, lon: -7.93 },
      view: "lately",
      radius: 10,
      month: (DEFAULTS.month % 12) + 1, // next month
      days: 7,
      show: "missing",
      order: "latest",
    } as const;
    const search = `lat=37.02&lon=-7.93&view=lately&radius=10&month=${near.month}&days=7&show=missing&order=latest`;
    expect(read(search)).toEqual(near);
    expect(writeNear(near).toString()).toBe(search);
    expect(writeNear(DEFAULTS).toString()).toBe("");
  });

  it("keeps a position to about a kilometre", () => {
    expect(read("lat=37.019356&lon=-7.930441").position).toEqual({ lat: 37.02, lon: -7.93 });
    expect(writeNear({ ...DEFAULTS, position: { lat: 37.019356, lon: -7.930441 } }).toString()).toBe(
      "lat=37.02&lon=-7.93",
    );
  });

  it("ignores what makes no sense", () => {
    expect(read("lat=91&lon=0")).toEqual(DEFAULTS);
    expect(read("lat=north&lon=0")).toEqual(DEFAULTS);
    expect(read("lat=&lon=0")).toEqual(DEFAULTS);
    expect(read("lat=37")).toEqual(DEFAULTS);
    expect(read("view=all&radius=far&month=13&days=1&show=some&order=random")).toEqual(DEFAULTS);
  });
});

describe("the distance in the URL", () => {
  it.each([
    ["5", 5],
    ["12", 10],
    ["13", 15],
    ["0", 1],
    ["500", 50],
    ["", 2],
  ])("%s is %i km", (asked, radius) => expect(read(`radius=${asked}`).radius).toBe(radius));
});

describe("listed", () => {
  const heron = makeSighting({ photos: 2, seen_on: "2026-12-20" });
  const kite = makeSighting({ photos: 0, seen_on: "2026-12-22" });
  const show = (which: "all" | "missing" | "photographed", order: "nearest" | "latest" = "nearest") =>
    listed([heron, kite], { show: which, order });

  it("filters by photographed or not, and keeps the nearest first unless the latest are wanted", () => {
    expect(show("all")).toEqual([heron, kite]);
    expect(show("missing")).toEqual([kite]);
    expect(show("photographed")).toEqual([heron]);
    expect(show("all", "latest")).toEqual([kite, heron]);
  });
});

describe("agoLabel", () => {
  const now = new Date(2026, 11, 25, 0, 30); // just after midnight, here
  it.each([
    ["2026-12-26", "today"], // already tomorrow where it was seen
    ["2026-12-25", "today"],
    ["2026-12-24", "yesterday"],
    ["2026-12-13", "12 days ago"],
  ])("%s is %s", (day, label) => expect(agoLabel(day, now)).toBe(label));
});

describe("spots", () => {
  it("joins the species seen at one spot and counts those still to photograph", () => {
    const at = { lat: 37.03, lon: -7.98, hotspot: "Ludo" };
    expect(
      spots([
        makeSighting({ ...at, photos: 1 }),
        makeSighting({ ...at, photos: 0 }),
        makeSighting({ lat: 37.1, lon: -8, hotspot: null, photos: 3 }),
      ]),
    ).toEqual([
      { key: "37.03,-7.98", lat: 37.03, lon: -7.98, name: "Ludo", species: 2, missing: 1 },
      { key: "37.1,-8", lat: 37.1, lon: -8, name: "Not a hotspot", species: 1, missing: 0 },
    ]);
  });
});
