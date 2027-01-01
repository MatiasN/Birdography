/** The path the app is served under, such as "/birdography/": from the page's <base>, which nginx fills in (BASE_PATH). */
export const basePath = (page: Document) => page.querySelector("base")?.getAttribute("href") ?? "/";

export const BASE = basePath(document);

/** Where an address from before BASE_PATH was set is now, or null when it is already under `base`. */
export const movedTo = ({ pathname, search, hash }: Pick<Location, "pathname" | "search" | "hash">, base = BASE) =>
  `${pathname}/`.startsWith(base) ? null : base + pathname.slice(1) + search + hash;
