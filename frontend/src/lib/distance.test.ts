import { describe, expect, it } from "vitest";
import { distanceKm, distanceLabel } from "@/lib/distance";

describe("distances", () => {
  it("measures along the surface", () => {
    const lisbon = { lat: 38.7223, lon: -9.1393 };
    const porto = { lat: 41.1579, lon: -8.6291 };
    expect(distanceKm(lisbon, porto)).toBeCloseTo(274, 0);
    expect(distanceKm(lisbon, lisbon)).toBe(0);
    expect(distanceKm({ lat: 0, lon: 179.5 }, { lat: 0, lon: -179.5 })).toBeCloseTo(111.2, 1); // across 180°
  });

  it.each([
    [0.034, "30 m"],
    [0.85, "850 m"],
    [0.997, "1.0 km"],
    [4.64, "4.6 km"],
    [120.4, "120 km"],
  ])("writes %s km as %s", (km, text) => {
    expect(distanceLabel(km)).toBe(text);
  });
});
