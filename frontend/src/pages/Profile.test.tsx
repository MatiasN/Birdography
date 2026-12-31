import { render, screen, waitFor } from "@testing-library/react";
import { createMemoryRouter, Outlet, RouterProvider } from "react-router-dom";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { User } from "@/api";
import type { LayoutContext } from "@/hooks/useLayout";
import { deferred, makePlace, me, mockApi, type Call, type Routes } from "@/test/api";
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
const NO_STATS: Routes = { "GET /stats": { body: { photos: 0, species: 0, places: 0 } }, ...NO_PLACES };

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
    mockApi({ ...NO_PLACES, "GET /stats": { body: { photos: 1893, species: 87, places: 41 } } });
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
    stats.resolve({ body: { photos: 2, species: 1, places: 0 } });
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
