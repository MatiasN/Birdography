import { render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryRouter, Outlet, RouterProvider } from "react-router-dom";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Stats, User } from "@/api";
import type { LayoutContext } from "@/hooks/useLayout";
import { deferred, makePlace, makeRegion, me, mockApi, type Call, type Routes } from "@/test/api";
import Profile from "@/pages/Profile";

/** Profile inside a parent that provides what Layout gives its pages. */
function renderProfile(logout = vi.fn<() => Promise<void>>(), setUser = vi.fn<(user: User) => void>()) {
  const context: LayoutContext = { user: me({ expires_at: "2026-12-16T12:00:00Z" }), setUser, logout };
  const router = createMemoryRouter(
    [{ element: <Outlet context={context} />, children: [{ path: "/profile", element: <Profile /> }] }],
    { initialEntries: ["/profile"] },
  );
  render(<RouterProvider router={router} />);
  return logout;
}

async function fill(current: string, fresh: string, repeat = fresh) {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText("Current password"), current);
  await user.type(screen.getByLabelText("New password"), fresh);
  await user.type(screen.getByLabelText("Repeat new password"), repeat);
  await user.click(screen.getByRole("button", { name: "Change password" }));
}

/** The stats of an account without photos, which the page asks for whatever the test is about. */
const NO_PLACES: Routes = { "GET /locations": { body: [] }, "GET /photos/locations": { body: [] } };
const makeStats = (overrides: Partial<Stats> = {}): Stats => ({
  photos: 0,
  species: 0,
  places: 0,
  undated: { photos: 0, species: 0 },
  years: [],
  families: [],
  top_places: [],
  ...overrides,
});
const NO_STATS: Routes = { "GET /stats": { body: makeStats() }, ...NO_PLACES };

const changes = (calls: Call[]) => calls.filter(({ method }) => method !== "GET");

const NEW = "a new password long enough";

describe("Profile password", () => {
  it("changes the password and clears the form", async () => {
    const calls = mockApi({ ...NO_STATS, "POST /auth/password": { status: 204 } });
    renderProfile();
    await fill("old password!", NEW);
    expect(await screen.findByText("Password changed.")).toBeInTheDocument();
    expect(changes(calls)[0].body).toEqual({ current_password: "old password!", new_password: NEW });
    expect(screen.getByLabelText("Current password")).toHaveValue("");
    expect(screen.getByLabelText("New password")).toHaveValue("");
  });

  it("refuses mismatched new passwords without asking the server", async () => {
    const calls = mockApi(NO_STATS);
    renderProfile();
    await fill("old password!", NEW, "something else entirely");
    expect(await screen.findByText("The new passwords do not match")).toBeInTheDocument();
    expect(changes(calls)).toEqual([]);
  });

  it.each<[string, Routes, string]>([
    [
      "a wrong current password",
      { "POST /auth/password": { status: 400, body: { detail: "Current password is wrong" } } },
      "Current password is wrong",
    ],
    [
      "throttling",
      { "POST /auth/password": { status: 429, body: { detail: "Too many failed attempts, try again later" } } },
      "Too many failed attempts, try again later",
    ],
    [
      "network errors",
      {
        "POST /auth/password": () => {
          throw new TypeError("offline");
        },
      },
      "Could not change the password",
    ],
  ])("shows the reason on %s", async (_, routes, message) => {
    mockApi({ ...NO_STATS, ...routes });
    renderProfile();
    await fill("old password!", NEW);
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.queryByText("Password changed.")).not.toBeInTheDocument();
  });

  it("replaces an old success note on the next attempt", async () => {
    const routes: Routes = { ...NO_STATS, "POST /auth/password": { status: 204 } };
    mockApi(routes);
    renderProfile();
    await fill("old password!", NEW);
    await screen.findByText("Password changed.");
    routes["POST /auth/password"] = { status: 400, body: { detail: "Current password is wrong" } };
    await fill("wrong one!!", NEW);
    expect(await screen.findByText("Current password is wrong")).toBeInTheDocument();
    expect(screen.queryByText("Password changed.")).not.toBeInTheDocument();
  });
});

const total = (name: string) => screen.findByRole("link", { name });

describe("Profile stats", () => {
  it("shows the totals, each a link to its list", async () => {
    mockApi({ ...NO_PLACES, "GET /stats": { body: makeStats({ photos: 1893, species: 87, places: 41 }) } });
    renderProfile();
    expect(await total("87 Species")).toHaveAttribute("href", "/species");
    expect(await total(`${(1893).toLocaleString()} Photos`)).toHaveAttribute("href", "/catalogue");
    expect(await total("41 Places")).toHaveAttribute("href", "/catalogue?view=places");
  });

  it("keeps their place while they load", async () => {
    const stats = deferred();
    mockApi({ ...NO_PLACES, "GET /stats": stats.promise });
    renderProfile();
    expect(await total("… Species")).toBeInTheDocument();
    stats.resolve({ body: makeStats({ photos: 2, species: 1 }) });
    expect(await total("1 Species")).toBeInTheDocument();
    expect(await total("0 Places")).toBeInTheDocument();
  });

  it("shows only the settings to an account without photos", async () => {
    mockApi(NO_STATS);
    renderProfile();
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Totals" })).not.toBeInTheDocument());
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Appearance" })).toBeInTheDocument();
  });

  it("says when they can't be loaded, and keeps the settings", async () => {
    mockApi({ ...NO_PLACES, "GET /stats": { status: 500 } });
    renderProfile();
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load your stats");
    expect(screen.queryByRole("heading", { name: "Totals" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Change password" })).toBeInTheDocument();
  });
});

/** The page with these stats, once their years are there. */
const showYears = (stats: Partial<Stats>) => {
  mockApi({ ...NO_PLACES, "GET /stats": { body: makeStats(stats) } });
  renderProfile();
  return screen.findByRole("heading", { name: "Year by year" });
};
/** How long each year's bar is. */
const bars = () => [...document.querySelectorAll<HTMLElement>("[data-slot=bar]")].map((bar) => bar.style.width);

describe("Profile years", () => {
  it("shows each year's new species, all so far and photos, and leads to its photos", async () => {
    await showYears({
      photos: 1351,
      years: [
        { year: 2026, photos: 1340, new_species: 3 },
        { year: 2025, photos: 1, new_species: 0 },
        { year: 2023, photos: 10, new_species: 12 },
      ],
    });
    const rows = screen.getAllByRole("link", { name: /new species/ });
    expect(rows.map((row) => row.textContent)).toEqual([
      `2026 3 new species · 15 in all · ${(1340).toLocaleString()} photos`,
      "2025 0 new species · 12 in all · 1 photo",
      "2023 12 new species · 12 in all · 10 photos",
    ]);
    expect(rows[0]).toHaveAttribute("href", "/catalogue?from=2026-01-01&to=2026-12-31");
    expect(bars()).toEqual(["25%", "0%", "100%"]);
    expect(screen.queryByText(/without a date/)).not.toBeInTheDocument();
  });

  it("has no bars while no photo shows a species", async () => {
    await showYears({ photos: 2, years: [{ year: 2026, photos: 2, new_species: 0 }] });
    expect(bars()).toEqual(["0%"]);
  });

  it.each([
    [{ photos: 3, species: 1 }, "Not in any year: 3 photos without a date, and 1 species with no dated photo."],
    [{ photos: 1, species: 0 }, "Not in any year: 1 photo without a date."],
  ])("says what is in no year", async (undated, text) => {
    await showYears({ photos: 3, undated });
    expect(screen.getByText(text)).toBeInTheDocument();
  });
});

/** The page with these stats and the texts of the rows of one of its cards, once it is there. */
async function showCard(title: string, stats: Partial<Stats>) {
  mockApi({ ...NO_PLACES, "GET /stats": { body: makeStats({ photos: 9, ...stats }) } });
  renderProfile();
  const heading = await screen.findByRole("heading", { level: 2, name: title });
  const card = heading.closest<HTMLElement>("[data-slot=card]")!;
  return { card, rows: () => within(card).getAllByRole("listitem") };
}

describe("Profile families", () => {
  it("shows each family's species and photos, and those without a family", async () => {
    const { card, rows } = await showCard("Families", {
      families: [
        { family: "Ardeidae", species: 4, photos: 1210 },
        { family: "Upupidae", species: 1, photos: 1 },
        { family: null, species: 2, photos: 5 },
      ],
    });
    expect(rows().map((row) => row.textContent)).toEqual([
      `Ardeidae 4 species · ${(1210).toLocaleString()} photos`,
      "Upupidae 1 species · 1 photo",
      "No family 2 species · 5 photos",
    ]);
    expect(bars()).toEqual(["100%", "25%", "50%"]);
    expect(within(card).queryByRole("link")).not.toBeInTheDocument();
    expect(within(card).queryByRole("button")).not.toBeInTheDocument();
  });

  it("shows the first 10, and the rest when asked", async () => {
    const families = Array.from({ length: 12 }, (_, i) => ({ family: `Family ${i}`, species: 12 - i, photos: 20 }));
    const { card, rows } = await showCard("Families", { families });
    expect(rows()).toHaveLength(10);
    await userEvent.click(within(card).getByRole("button", { name: "Show all 12", expanded: false }));
    expect(rows()).toHaveLength(12);
    await userEvent.click(within(card).getByRole("button", { name: "Show fewer", expanded: true }));
    expect(rows()).toHaveLength(10);
  });
});

describe("Profile top places", () => {
  it("shows their region, photos and species, and leads to their pages", async () => {
    const lisbon = makeRegion({ code: "PT-11", name: "Lisboa" });
    const { card, rows } = await showCard("Most photographed places", {
      top_places: [
        { location: makePlace({ id: 7, name: "Tejo", region: lisbon }), photos: 8, species: 45 },
        { location: makePlace({ id: 8, name: null, region: null }), photos: 2, species: 0 },
        { location: makePlace({ id: 9, name: null, region: null }), photos: 1, species: 1 },
      ],
    });
    expect(rows().map((row) => row.textContent)).toEqual([
      "Tejo Lisboa, Portugal · 8 photos · 45 species",
      "Unnamed place 2 photos · 0 species",
      "Unnamed place 1 photo · 1 species",
    ]);
    expect(bars()).toEqual(["100%", "25%", "12.5%"]);
    const links = within(card).getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual([7, 8, 9].map((id) => `/catalogue/places/${id}`));
  });

  it("leaves out the cards that would be empty", async () => {
    await showCard("Year by year", {});
    expect(screen.queryByRole("heading", { name: "Families" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Most photographed places" })).not.toBeInTheDocument();
  });
});

const visited = (id: number, name: string | null) => ({ location: makePlace({ id, name }), photos: 1, species: 1 });

describe("Profile places", () => {
  it.each([
    [[visited(1, null), visited(2, "Ludo")], "2 places, 1 without a name."],
    [[visited(2, "Ludo")], "1 place, all with a name."],
  ])("says how many there are and how many need a name", async (places, text) => {
    const every = places.map(({ location }) => location);
    mockApi({ ...NO_STATS, "GET /locations": { body: every }, "GET /photos/locations": { body: places } });
    renderProfile();
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Name and rename places" })).toHaveAttribute("href", "/profile/places");
  });

  it("still leads there when they can't be loaded", async () => {
    const calls = mockApi({ ...NO_STATS, "GET /locations": { status: 500 } });
    renderProfile();
    await waitFor(() => expect(calls).toHaveLength(3));
    expect(screen.getByText("Where you took your photos, to name and rename.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Name and rename places" })).toBeInTheDocument();
  });
});

describe("Profile", () => {
  beforeEach(() => void mockApi(NO_STATS));

  it("shows who is logged in and until when", () => {
    renderProfile();
    expect(screen.getByRole("heading", { level: 1, name: "me@example.com" })).toBeInTheDocument();
    expect(screen.getByText(/Signed in on this device until/)).toHaveTextContent("2026");
    expect(screen.getByText("M")).toBeInTheDocument();
  });

  it("has the theme choice and the password and session sections", () => {
    renderProfile();
    for (const name of ["Appearance", "Species names", "Password", "Session"]) {
      expect(screen.getByRole("heading", { level: 2, name })).toBeInTheDocument();
    }
    expect(screen.getByRole("radiogroup", { name: "Theme" })).toBeInTheDocument();
    expect(screen.getByRole("radiogroup", { name: "Species names" })).toBeInTheDocument();
  });

  it("logs out", async () => {
    const logout = renderProfile(vi.fn<() => Promise<void>>().mockResolvedValue());
    await userEvent.click(screen.getByRole("button", { name: "Log out" }));
    expect(logout).toHaveBeenCalledOnce();
  });
});
