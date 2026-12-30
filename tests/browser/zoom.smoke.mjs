import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { launch } from "./browser.mjs";

// The game modes with large feedback in a real round. In the zoom challenge every stage is a pin on the map.
const server = await createServer({
  mode: "demo", cacheDir: "node_modules/.vite-zoom", server: { port: 0, strictPort: false, hmr: false },
  define: { "import.meta.env.VITE_GOOGLE_MAPS_KEY": JSON.stringify("test") },
  resolve: { alias: { "@googlemaps/js-api-loader": fileURLToPath(new URL("./maps.mock.mjs", import.meta.url)) } },
});
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await launch();
const shots = process.env.ZOOM_SHOTS;
try {
  await Promise.all([[1366, 768], [360, 640], [667, 375]].map(async ([width, height]) => {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: "reduce", locale: "nl-NL" });
    page.setDefaultTimeout(10000);
    // The same start on every run, another one per screen size.
    await page.addInitScript(seed => {
      Math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    }, width);
    const problems = [];
    page.on("pageerror", error => problems.push(error.message));
    await page.route("**/*", route => {
      const target = route.request().url();
      if (target === url + "api/quota") return route.fulfill({ json: { allowed: true, remaining: 50, limit: 60 } });
      return target.startsWith(url) ? route.continue() : route.abort();
    });
    await page.goto(url + "#waar");
    await page.waitForSelector("#play");
    await page.selectOption("#rounds", "1");
    await page.selectOption("#format-mode", "zoom");
    await page.evaluate(() => { window.useSearch = true; });
    await page.click("#play");
    await page.waitForFunction(() => !document.querySelector("#game").hidden && !document.querySelector("#hints").hidden);
    const { country, continent, title } = await page.evaluate(async () => {
      const { worldAreas } = await import("/src/game/locations.ts");
      const { distance } = await import("/src/game/game.ts");
      const { areaName } = await import("/src/game/world.ts");
      const { continents } = await import("/src/game/locations.ts");
      const { location } = window.calls.searches.at(-1);
      const area = worldAreas.toSorted((a, b) => distance(a, location) - distance(b, location))[0];
      window.right = { lat: area.lat, lng: area.lng };
      const other = worldAreas.find(row => row.continent === area.continent && row.country !== area.country && row.kind === "city");
      window.wrong = { lat: other.lat, lng: other.lng };
      return { country: areaName(area.country), continent: continents[area.continent], title: areaName(other.country) };
    });
    const pin = async name => {
      await page.evaluate(name => { window.testMapClick = window[name]; }, name);
      await page.locator("#map").click({ position: { x: 30, y: 30 } });
    };
    // A second confirmation has to wait a moment, see the double click below.
    const settle = () => page.waitForTimeout(550);
    const news = page.locator(".format-news");
    const guess = page.locator("#guess"), banner = page.locator(".format-banner");
    assert.ok(await guess.isDisabled());
    assert.equal(await page.locator("#panel select, #panel input").count(), 0);
    await page.evaluate(() => { window.ocean = { lat: 30, lng: -40 }; });
    await pin("ocean");
    assert.ok(await guess.isDisabled());
    assert.equal(await guess.innerText(), "Zet je speld in het juiste werelddeel");

    // The same pin serves the next stage while it is right.
    await pin("wrong");
    assert.equal(await guess.innerText(), "Bevestig " + continent);
    const fits = await page.evaluate(() => window.calls.fits);
    // A double click answers one stage, not two.
    await guess.dblclick();
    assert.equal(await news.innerText(), `Werelddeel: ${continent}. Goed!`);
    assert.match(await banner.innerText(), new RegExp(`Werelddeel: ${continent}\\s+✓ Goed!`));
    assert.equal(await page.evaluate(() => window.calls.fits), fits + 1);
    assert.equal(await guess.innerText(), "Bevestig " + title);
    if (shots) await page.screenshot({ path: `${shots}/zoom-${width}-right.png` });

    await settle();
    // The map moves to the right country, also when the player already looks closer.
    await page.evaluate(() => { window.testView = { west: window.right.lng, east: window.right.lng + .1, south: window.right.lat, north: window.right.lat + .1 }; });
    await guess.focus();
    await page.keyboard.press("Enter");
    assert.equal(await page.evaluate(() => window.calls.fits), fits + 2);
    await page.evaluate(() => { window.testView = undefined; });
    assert.equal(await news.innerText(), `Land: ${country}. Helaas, niet ${title}. Kies nu de exacte plek`);
    assert.match(await banner.innerText(), new RegExp(`Land: ${country}\\s+✗ Helaas, niet ${title}`));
    const [area, box] = [await page.locator("#game").boundingBox(), await banner.boundingBox()];
    assert.ok(box.x >= 0 && box.x + box.width <= width && box.y >= area.y, JSON.stringify(box));
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    // The wrong pin is gone, so the exact spot needs a new one.
    assert.ok(await guess.isDisabled());
    assert.match(await page.innerText(".format-round"), new RegExp(`✗ Land: ${country} · Kies nu de exacte plek`));
    if (shots) await page.screenshot({ path: `${shots}/zoom-${width}-wrong.png` });
    // The keyboard goes on from there.
    assert.equal(await page.evaluate(() => document.activeElement.id), "map");
    await page.keyboard.press("Shift+ArrowUp");
    const { found, away } = await page.evaluate(async () => {
      const { placeOf } = await import("/src/formats/pin-place.ts");
      const { distance } = await import("/src/game/game.ts");
      const [lat, lng] = document.querySelector(".map-position").textContent.split(" · ").map(text => parseFloat(text.replace(",", ".")));
      return { found: placeOf({ lat, lng }), away: distance({ lat, lng }, window.right) };
    });
    assert.ok(away < 9000, JSON.stringify([found, away]));
    await pin("right");
    assert.equal(await banner.count(), 0);
    assert.equal(await guess.innerText(), "Bevestig mijn gok");
    // A double click on the final guess still shows the result.
    await guess.dblclick();
    await page.waitForSelector(".recap-card");
    assert.match(await page.innerText(".format-results"), /Inzoomen 1\/2/);
    const saved = await page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith("somewhere.atlas.v1."))
      .map(key => JSON.parse(localStorage.getItem(key))));
    assert.deepEqual(saved.map(row => row.stages), [[1, 2]]);

    // Warmer or colder: every guess gets an answer on the screen, the first one too.
    await page.goto(url + "?again#waar");
    await page.waitForSelector("#play");
    await page.selectOption("#rounds", "1");
    await page.selectOption("#format-mode", "temperature");
    await page.evaluate(() => { window.useSearch = true; });
    await page.click("#play");
    await page.waitForFunction(() => !document.querySelector("#game").hidden && !document.querySelector("#hints").hidden);
    await page.evaluate(() => {
      const { location } = window.calls.searches.at(-1);
      const { lat, lng } = location.toJSON?.() ?? location;
      const off = degrees => ({ lat: lat + (lat > 0 ? -degrees : degrees), lng });
      Object.assign(window, { far: off(30), near: off(2), farther: off(12) });
    });
    for (const [name, text] of [["far", /^IJskoud\s+Verplaats je speld/], ["near", /^Warmer!\s+Nu: warm/], ["farther", /^Kouder!\s+Nu: koud/]]) {
      await pin(name);
      assert.equal(await banner.count(), 0);
      await guess.click();
      assert.match(await banner.innerText(), text);
      const box = await banner.boundingBox();
      assert.ok(box.x >= 0 && box.x + box.width <= width, JSON.stringify(box));
      // The panel keeps the feedback in view above the button.
      const [kept, button] = [await page.locator(".format-stage strong").boundingBox(), await guess.boundingBox()];
      assert.ok(kept.height > 10 && kept.y + kept.height <= button.y + 1, JSON.stringify([kept, button]));
      if (shots) await page.screenshot({ path: `${shots}/heat-${width}-${name}.png` });
    }

    // When time runs out after a wrong stage, the pin that went away still counts.
    if (width === 1366) {
      await page.clock.install();
      await page.goto(url + "?time#waar");
      await page.waitForSelector("#play");
      await page.selectOption("#rounds", "1");
      await page.selectOption("#format-mode", "zoom");
      await page.selectOption("#format-timer", "30");
      await page.evaluate(() => { window.useSearch = true; });
      await page.click("#play");
      await page.waitForFunction(() => !document.querySelector("#game").hidden && !document.querySelector("#hints").hidden);
      await page.evaluate(async () => {
        const { worldAreas } = await import("/src/game/locations.ts");
        const { distance } = await import("/src/game/game.ts");
        const { location } = window.calls.searches.at(-1);
        const other = worldAreas.toSorted((a, b) => distance(b, location) - distance(a, location)).find(area => area.kind === "city");
        window.wrong = { lat: other.lat, lng: other.lng };
      });
      await pin("wrong");
      await guess.click();
      assert.match(await banner.innerText(), /✗ Helaas/);
      assert.ok(await guess.isDisabled());
      await page.clock.fastForward(31000);
      await page.waitForSelector(".recap-card");
      assert.match(await page.innerText(".recap-card"), /\d km/);
      assert.doesNotMatch(await page.innerText("#panel"), /Geen gok/);
    }
    assert.deepEqual(problems, []);
    await page.close();
    console.log("Zoom challenge", width, "OK");
  }));
} finally {
  await browser.close();
  await server.close();
}
