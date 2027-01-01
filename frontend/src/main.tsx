import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router-dom";
import { BASE, movedTo } from "@/base";
import "@/index.css";
import { routes } from "@/routes";
import { followSystemTheme } from "@/theme";

const root = document.getElementById("root");
if (!root) throw new Error("index.html has no #root element");

followSystemTheme(); // public/theme.js set the first theme; this keeps "System" in step with the device

const moved = movedTo(window.location);
if (moved) {
  window.location.replace(moved);
} else {
  // Without its last slash: with it, the router shows an empty page at "/birdography".
  const basename = BASE.slice(0, -1);
  createRoot(root).render(
    <StrictMode>
      <RouterProvider router={createBrowserRouter(routes, { basename })} />
    </StrictMode>,
  );
}
