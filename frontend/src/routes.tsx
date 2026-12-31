import { Navigate, type RouteObject } from "react-router-dom";
import Layout from "@/Layout";
import { PageFailed } from "@/components/Problem";
import Login from "@/pages/Login";
import Catalogue from "@/pages/Catalogue";
import MyPlaces from "@/pages/MyPlaces";
import PlacePage from "@/pages/PlacePage";
import Profile from "@/pages/Profile";
import SpeciesList from "@/pages/SpeciesList";
import SpeciesPage from "@/pages/SpeciesPage";

/** Every tab and page inside the layout. */
const pages: RouteObject[] = [
  // The old addresses still work: bookmarks, and `next=` links from before the tabs.
  { path: "/", element: <Navigate to="/catalogue" replace /> },
  { path: "/account", element: <Navigate to="/profile" replace /> },
  { path: "/catalogue", element: <Catalogue /> },
  { path: "/catalogue/places/:id", element: <PlacePage /> },
  { path: "/species", element: <SpeciesList /> },
  { path: "/species/:id", element: <SpeciesPage /> },
  // Loaded when first opened, like the Map: the queue itself lives in Layout, so uploads don't wait for it.
  { path: "/upload", lazy: async () => ({ Component: (await import("@/pages/Upload")).default }) },
  // Loaded when the Map tab is first opened: Leaflet, supercluster and the clustering aren't needed elsewhere.
  { path: "/map", lazy: async () => ({ Component: (await import("@/pages/MapPage")).default }) },
  // Loaded when first opened, like the Map: it brings Leaflet.
  { path: "/near-me", lazy: async () => ({ Component: (await import("@/pages/NearMe")).default }) },
  { path: "/profile", element: <Profile /> },
  { path: "/profile/places", element: <MyPlaces /> },
];

export const routes: RouteObject[] = [
  { path: "/login", element: <Login />, errorElement: <PageFailed /> },
  {
    element: <Layout />,
    errorElement: <PageFailed />,
    // A page that fails leaves the layout as it is, with the tabs and the uploads in progress.
    children: [{ errorElement: <PageFailed />, children: pages }],
  },
];
