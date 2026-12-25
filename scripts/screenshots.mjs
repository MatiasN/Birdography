// Screenshots of the real app for the README (docs/screenshots/*.webp), taken against the dev stack. Runs inside
// the Playwright image, started by scripts/screenshots.sh, which passes the stack's address and login and a folder
// of sample files for the Upload tab. With names as arguments (`near-me`, `species-phone`) it takes only those.
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? "playwright");

const { BASE, EMAIL, PASSWORD, OUT, FILES } = process.env;
const WIDE = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
const QUALITY = 0.85; // lossy WebP: about a seventh of a PNG, text still sharp

const only = process.argv.slice(2);
/** Whether to take this screenshot: `near-me` as an argument also stands for near-me-dark and near-me-phone. */
const wanted = (name) => only.length === 0 || only.some((asked) => name === asked || name.startsWith(`${asked}-`));

const browser = await chromium.launch();

/** A logged-in tab at the given size; dark through the app's own theme choice, so the screenshot is what users get. */
async function open(viewport, { dark = false } = {}) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 2 });
  const page = await context.newPage();
  await page.goto(`${BASE}/login`);
  await page.getByLabel("Email").fill(EMAIL);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL(/\/catalogue/);
  await page.evaluate((theme) => localStorage.setItem("theme", theme), dark ? "dark" : "light");
  await page.reload();
  return page;
}

/** PNG → WebP, encoded by Chromium itself, so no image library is needed. */
async function save(page, name) {
  await page.waitForFunction(() => !document.querySelector(".leaflet-tile:not(.leaflet-tile-loaded)"), null, {
    timeout: 30000,
  }); // every map tile; one that fails never counts as loaded, so a map with holes stops the script
  await page.waitForTimeout(600); // photos and fading map tiles settle
  const png = await page.screenshot();
  const dataUrl = await page.evaluate(
    ([b64, quality]) =>
      new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement("canvas");
          canvas.width = img.width;
          canvas.height = img.height;
          canvas.getContext("2d").drawImage(img, 0, 0);
          resolve(canvas.toDataURL("image/webp", quality));
        };
        img.src = `data:image/png;base64,${b64}`;
      }),
    [png.toString("base64"), QUALITY],
  );
  const { writeFile } = await import("node:fs/promises");
  await writeFile(`${OUT}/${name}.webp`, Buffer.from(dataUrl.split(",")[1], "base64"));
  console.log(`${name}.webp`);
}

const tiles = (page) => page.locator("main button:has(img)");

// Catalogue with a photo open, light and dark: the first photo with a species, so the details show one.
const identified = (page) => tiles(page).filter({ hasNotText: "No species yet" }).first();
for (const dark of [false, true]) {
  if (!wanted(dark ? "catalogue-dark" : "catalogue")) continue;
  const page = await open(WIDE, { dark });
  await tiles(page).first().waitFor();
  await identified(page).click();
  await page.getByRole("complementary").waitFor();
  await page.getByRole("complementary").locator(".leaflet-tile-loaded").first().waitFor({ timeout: 15000 });
  await save(page, dark ? "catalogue-dark" : "catalogue");
  await page.context().close();
}

// Map with a group open, light and dark.
for (const dark of [false, true]) {
  if (!wanted(dark ? "map-dark" : "map")) continue;
  const page = await open(WIDE, { dark });
  await page.goto(`${BASE}/map`);
  const markers = page.locator(".leaflet-marker-icon");
  await markers.first().waitFor();
  await page.waitForTimeout(800); // clusters settle after fitBounds
  // The busiest group: its marker shows the largest count.
  const counts = await markers.evaluateAll((els) => els.map((el) => Number(el.textContent) || 1));
  await markers.nth(counts.indexOf(Math.max(...counts))).click();
  await page.getByRole("complementary").waitFor();
  await page.locator(".leaflet-tile-loaded").first().waitFor({ timeout: 15000 });
  await save(page, dark ? "map-dark" : "map");
  await page.context().close();
}

/**
 * The Upload tab with a RAW+JPEG pair held because the files look like two shots, and a file already sent.
 * `fresh` is a JPEG new to this run (each theme needs its own, or the second is a duplicate).
 */
async function uploadShot(viewport, { dark, fresh, name, phone = false }) {
  if (!wanted(name)) return;
  const page = await open(viewport, { dark });
  await page.goto(`${BASE}/upload`);
  await page.getByRole("combobox", { name: "Add a species for the batch" }).fill("kingf");
  await page.getByRole("option", { name: /Common Kingfisher/ }).click();
  await page.locator('input[type="file"]').setInputFiles([`${FILES}/DSC_0412.NEF`, `${FILES}/DSC_0412.JPG`, `${FILES}/${fresh}`]);
  await page.getByRole("alert").waitFor();
  await page.locator("li", { hasText: fresh }).first().getByText("Done").waitFor({ timeout: 20000 });
  if (phone) {
    // Scroll so the batch species, the held pair's notice and the uploaded file are in view under the top bar.
    await page.getByText("Species for every photo in this batch").first().evaluate((el) => {
      el.scrollIntoView({ block: "start" });
      window.scrollBy(0, -72);
    });
  }
  await save(page, name);
  await page.context().close();
}

await uploadShot(WIDE, { dark: false, fresh: "DSC_0413.JPG", name: "upload" });
await uploadShot(WIDE, { dark: true, fresh: "DSC_0414.JPG", name: "upload-dark" });
await uploadShot(PHONE, { dark: false, fresh: "DSC_0415.JPG", name: "upload-phone", phone: true });

// The Catalogue on a phone.
if (wanted("catalogue-phone")) {
  const page = await open(PHONE);
  await tiles(page).first().waitFor();
  await save(page, "catalogue-phone");
  await page.context().close();
}

// A photo's sheet on a phone.
if (wanted("photo-phone")) {
  const page = await open(PHONE);
  await tiles(page).first().waitFor();
  await identified(page).click();
  const sheet = page.getByRole("dialog");
  await sheet.waitFor();
  await sheet.locator(".leaflet-tile-loaded").first().waitFor({ timeout: 15000 });
  await save(page, "photo-phone");
  await page.context().close();
}

/** The same page on a wide screen, light and dark, and on a phone; `ready` waits until it shows what it should. */
async function shots(name, path, ready, { phone = true } = {}) {
  const takes = [
    [name, WIDE, false],
    [`${name}-dark`, WIDE, true],
    ...(phone ? [[`${name}-phone`, PHONE, false]] : []),
  ];
  for (const [take, viewport, dark] of takes) {
    if (!wanted(take)) continue;
    const page = await open(viewport, { dark });
    await ready(page, path, viewport === PHONE);
    await save(page, take);
    await page.context().close();
  }
}

const covers = (page) => page.locator("main a:has(img)");

// The Species tab, and the page of the species with the most photos.
await shots("species", "/species", async (page, path) => {
  await page.goto(BASE + path);
  await covers(page).first().waitFor();
});
await shots(
  "species-page",
  "/species",
  async (page, path) => {
    await page.goto(BASE + path);
    await page.getByRole("radio", { name: "Most photos" }).click();
    await covers(page).first().click();
    await tiles(page).first().waitFor();
  },
  { phone: false },
);

// The Catalogue by place. Some of the seeded places get a name first, as a user would give them; the seeder puts the
// same photos in the same positions every time.
const PLACES = [
  ["Vascão river bend", 37.502, -7.673],
  ["Santa Clara reservoir", 37.534, -8.387],
  ["Cork oak trail", 37.512, -7.69],
  ["Pedrógão dam", 38.073, -7.644],
  ["Orada olive groves", 38.083, -7.654],
  ["Old watermill", 37.5, -7.709],
  ["Reedbed hide", 38.068, -7.654],
  ["Santa Clara dam", 37.507, -8.428],
];

/** Kilometres between two positions, along the surface. */
function kilometres([lat1, lon1], [lat2, lon2]) {
  const rad = Math.PI / 180;
  const a =
    Math.sin(((lat2 - lat1) * rad) / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lon2 - lon1) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(a));
}

const get = async (page, path) => (await page.request.get(`${BASE}/api${path}`)).json();

/** Names the places of PLACES, and returns the id of the first: the one with the most photos. */
async function namePlaces(page) {
  const places = await get(page, "/photos/locations");
  const ids = [];
  for (const [name, lat, lon] of PLACES) {
    const found = places.find(({ location }) => kilometres([lat, lon], [location.lat, location.lon]) < 0.4);
    if (found) await page.request.patch(`${BASE}/api/locations/${found.location.id}`, { data: { name } });
    ids.push(found?.location.id);
  }
  return ids[0];
}

await shots("places", "/catalogue?view=places", async (page, path) => {
  await namePlaces(page);
  await page.goto(BASE + path);
  await covers(page).first().waitFor();
});

// A place's own page.
await shots(
  "place-page",
  "/catalogue/places",
  async (page, path) => {
    await page.goto(`${BASE}${path}/${await namePlaces(page)}`);
    await tiles(page).first().waitFor();
    await page.getByRole("list", { name: "Species here" }).waitFor();
    await page.locator(".leaflet-tile-loaded").first().waitFor({ timeout: 15000 });
  },
  { phone: false },
);

// Near me, around Faro. The sightings are made up, so no eBird key is needed and the picture stays the same; which
// species are photographed, and their photos, are the dev account's own.
const HERE = [37.1, -7.95];
const SIGHTINGS = [
  // English, Portuguese and scientific name, hotspot (null: a private spot), position, days ago, how many
  ["Iberian Magpie", "Charneco", "Cyanopica cooki", null, 37.128, -7.93, 1, 6],
  ["Eurasian Wren", "Carriça", "Nannus troglodytes", null, 37.128, -7.93, 1, 1],
  ["White Stork", "Cegonha-branca", "Ciconia ciconia", "Ludo", 37.03, -7.985, 0, 14],
  ["Greater Flamingo", "Flamingo-comum", "Phoenicopterus roseus", "Ludo", 37.03, -7.985, 0, 62],
  ["Common Kingfisher", "Guarda-rios", "Alcedo atthis", "Quinta do Lago", 37.035, -8.022, 2, 2],
  ["Western Swamphen", "Caimão-comum", "Porphyrio porphyrio", "Quinta do Lago", 37.035, -8.022, 1, 5],
  ["Grey Heron", "Garça-real", "Ardea cinerea", "Quinta do Lago", 37.035, -8.022, 1, 3],
  ["Osprey", "Águia-pesqueira", "Pandion haliaetus", "Quinta de Marim", 37.036, -7.818, 3, 1],
  ["European Robin", "Pisco-de-peito-ruivo", "Erithacus rubecula", "Quinta de Marim", 37.036, -7.818, 0, 4],
  ["Pied Avocet", "Alfaiate", "Recurvirostra avosetta", "Salinas da Fuseta", 37.06, -7.752, 5, 28],
  ["Great Cormorant", "Corvo-marinho-comum", "Phalacrocorax carbo", "Salinas da Fuseta", 37.06, -7.752, 2, 9],
  ["Bluethroat", "Pisco-de-peito-azul", "Luscinia svecica", "Caniçal de Vilamoura", 37.088, -8.135, 4, 1],
  ["Crested Tit", "Chapim-de-poupa", "Lophophanes cristatus", "Barranco do Velho", 37.238, -7.937, 6, 2],
  ["Eurasian Blue Tit", "Chapim-azul", "Cyanistes caeruleus", "Fonte Férrea", 37.262, -7.89, 8, 3],
];

await shots("near-me", `/near-me?lat=${HERE[0]}&lon=${HERE[1]}`, async (page, path, phone) => {
  const mine = await get(page, "/photos/species");
  const answer = SIGHTINGS.map(([name_en, name_pt, scientific_name, hotspot, lat, lon, days, count]) => {
    const known = mine.find(({ species }) => species.scientific_name === scientific_name);
    return {
      species: { id: known?.species.id ?? null, name_en, name_pt, scientific_name, ebird_code: scientific_name },
      photos: known?.photos ?? 0,
      cover_photo_id: known?.cover_photo_id ?? null,
      seen_on: new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
      count,
      lat,
      lon,
      distance_km: Math.round(kilometres(HERE, [lat, lon]) * 10) / 10,
      hotspot,
      hotspot_id: hotspot && "L0",
    };
  }).toSorted((a, b) => a.distance_km - b.distance_km);
  await page.route(/\/api\/near\?/, (route) => route.fulfill({ json: answer }));
  await page.goto(BASE + path);
  await page.getByRole("list", { name: "Species reported" }).getByRole("listitem").first().waitFor();
  await page.locator(".leaflet-tile-loaded").first().waitFor({ timeout: 15000 });
  if (phone) await page.evaluate(() => window.scrollBy(0, 116)); // the map right under the top bar
});

await browser.close();
