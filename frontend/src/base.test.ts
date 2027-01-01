import { expect, test } from "vitest";
import { BASE, basePath, movedTo } from "@/base";

test("the base path comes from the page, and is / without one", () => {
  const page = document.implementation.createHTMLDocument();
  expect(basePath(page)).toBe("/");
  page.head.innerHTML = '<base href="/birdography/">';
  expect(basePath(page)).toBe("/birdography/");
  expect(BASE).toBe("/");
});

test.each([
  ["http://pi/birdography", null],
  ["http://pi/birdography/catalogue?photo=1", null],
  ["http://pi/", "/birdography/"],
  ["http://pi/catalogue?photo=1#top", "/birdography/catalogue?photo=1#top"],
  ["http://pi/birdography2", "/birdography/birdography2"],
])("%s under /birdography/ moves to %s", (address, expected) => {
  expect(movedTo(new URL(address), "/birdography/")).toBe(expected);
});

test("without a base path every address stays", () => {
  expect(movedTo(new URL("http://pi/catalogue"))).toBeNull();
});
