import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { decodeChallenge, decodeResult, encodeResult } from "../../src/challenges/codes.ts";

const server = await createServer({
  mode: "demo", cacheDir: "node_modules/.vite-challenges",
  server: { port: 0, strictPort: false, hmr: false },
  define: { "import.meta.env.VITE_GOOGLE_MAPS_KEY": JSON.stringify("test") },
  resolve: { alias: {
    "@googlemaps/js-api-loader": fileURLToPath(new URL("./maps.mock.mjs", import.meta.url)),
  } },
});
const browser = await chromium.launch({ channel: "msedge", headless: true });
try {
  await server.listen();
  const url = server.resolvedUrls.local[0];
  for (const width of [360, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 800 } });
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    let reservations = 0;
    await page.clock.setFixedTime(new Date("2026-02-20T13:00:00Z"));
    await page.route("**/*", route => {
      if (route.request().url() === url + "api/quota") {
        if (route.request().method() === "POST") reservations++;
        return route.fulfill({ json: { allowed: true, remaining: 5, limit: 6 } });
      }
      return route.request().url().startsWith(url) ? route.continue() : route.abort();
    });
    await page.goto(url + "?lang=nl#uitdaging");
    const box = page.locator(".challenge-maker");
    const search = box.locator('[type="search"]');
    // Areas sharing a name read differently: centre, and roads by distance and direction.
    await search.fill("amster");
    const amsterdam = await box.locator(".challenge-matches button").allInnerTexts();
    assert.equal(new Set(amsterdam).size, amsterdam.length, "Every match reads differently");
    assert.ok(amsterdam.includes("+ Amsterdam · stadscentrum · Nederland"), amsterdam.join("\n"));
    assert.ok(amsterdam.includes("+ Amsterdam · weg buiten de stad, 19 km ten noorden · Nederland"));
    for (const city of ["Graz", "Vienna", "Bregenz", "Linz", "Salzburg"]) {
      await search.fill(city);
      await box.locator(".challenge-matches button").first().click();
    }
    assert.ok(await search.isDisabled());
    await box.locator("ol button").last().click();
    assert.ok(await search.isEnabled());
    const code = await box.getByLabel("Uitdagingscode", { exact: true }).first().inputValue();
    assert.deepEqual(decodeChallenge(code).map(a => a.title), ["Graz", "Vienna", "Bregenz", "Linz"]);
    assert.equal(await box.getByLabel("Deellink").inputValue(), url + "#waar?challenge=" + code);
    assert.equal(await box.locator("a").getAttribute("href"), "#waar?challenge=" + code);
    await box.locator("summary").first().click();
    await box.locator("form input").fill("invalid");
    await box.locator("form button").click();
    assert.ok(await box.locator('[role="alert"]').isVisible());
    const results = page.locator(".challenge-results");
    await results.locator("summary").click();
    await results.locator("input").first().fill(encodeResult(code, [0, 1, 2, 3]));
    const other = results.locator("input").last();
    await other.fill(encodeResult("daily:2026-02-20", [1]));
    assert.match(await results.innerText(), /verschillende spellen/);
    await other.fill(encodeResult(code, [0, 1, 2, 4]));
    assert.equal(await results.locator("strong").innerText(), "Je wint!");
    for (const [lang, text] of [["de", "Du gewinnst!"], ["fr", "Vous gagnez !"], ["en", "You win!"]]) {
      await page.selectOption("#language", lang);
      assert.equal(await results.locator("strong").innerText(), text);
      assert.equal(await box.locator("ol li").count(), 4);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    assert.equal(reservations, 0);
    await box.locator("a").click();
    await page.click("#play");
    for (let i = 0; i < 4; i++) {
      if (i) await page.click("#guess");
      await page.waitForSelector("#guess:disabled");
      await page.click("#map");
      await page.click("#guess");
      if (i < 3) assert.equal(await results.count(), 0);
    }
    assert.equal(reservations, 4);
    await results.locator("summary").click();
    assert.equal(decodeResult(await results.locator("input").first().inputValue()).game, code);
    await page.goto(url + "?lang=en#vandaag");
    await page.click("#play");
    await page.click("#map");
    await page.click("#guess");
    assert.equal(reservations, 5);
    await results.locator("summary").click();
    const daily = await results.locator("input").first().inputValue();
    assert.equal(decodeResult(daily).game, "daily:2026-02-20");
    await other.fill(encodeResult("daily:2026-02-21", [1]));
    assert.match(await results.innerText(), /different games/);
    await other.fill(daily);
    assert.equal(await results.locator("strong").innerText(), "Draw.");
    await other.fill("invalid");
    assert.equal(await results.locator("table").count(), 0);
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log("Challenge creator and result comparisons OK");
} finally {
  await browser.close();
  await server.close();
}
