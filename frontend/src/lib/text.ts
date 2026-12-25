/** Case-, accent- and hyphen-insensitive, as the API's species search: "garca real" finds "Garça-real". */
const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replaceAll("-", " ")
    .toLowerCase();

/** Whether any of the names contains the search text. An empty search matches everything that has a name. */
export function matchesText(search: string, ...names: (string | null | undefined)[]): boolean {
  const wanted = fold(search.trim());
  return names.some((name) => typeof name === "string" && fold(name).includes(wanted));
}
