import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { launch } from "./browser.mjs";

const server = await createServer({
  mode: "demo", cacheDir: "node_modules/.vite-recap", server: { port: 0, strictPort: false, hmr: false },
  define: { "import.meta.env.VITE_GOOGLE_MAPS_KEY": JSON.stringify("test") },
  resolve: { alias: { "@googlemaps/js-api-loader": fileURLToPath(new URL("./maps.mock.mjs", import.meta.url)) } },
});
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await launch();
const shots = process.env.RECAP_SHOTS;
try {
  for (const [width, height, reducedMotion] of [[1366, 768, "no-preference"], [390, 844, "reduce"], [360, 640, "reduce"]]) {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion, locale: "nl-NL" });
    page.setDefaultTimeout(5000);
    const problems = [];
    page.on("pageerror", error => problems.push(error.message));
    await page.route("**/*", route => {
      const target = route.request().url();
      if (target === url + "api/quota") return route.fulfill({ json: { allowed: true, remaining: 50, limit: 60 } });
      if (target.startsWith(url)) return route.continue();
      problems.push("Unexpected request: " + target);
      return route.abort();
    });
    const card = page.locator(".recap-card");
    const shot = name => shots && page.screenshot({ path: `${shots}/recap-${width}-${name}.png` });
    // The map and its button may never disappear behind the card.
    const clear = async () => {
      // The card follows the panel one frame after it grows.
      await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
      const [a, b] = [await card.boundingBox(), await page.locator("#panel").boundingBox()];
      assert.ok(a.x >= b.x + b.width || a.y + a.height <= b.y + 1, JSON.stringify([a, b]));
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    };

    await page.goto(url + "#waar");
    await page.waitForSelector("#play");
    await page.selectOption("#rounds", "3");
    await page.click("#play");
    const guesses = [[{ lat: 52, lng: 4 }, { lat: 52.1, lng: 4 }], [{ lat: 48, lng: 11 }, { lat: 46, lng: 11 }], [{ lat: -33, lng: 151 }, { lat: 10, lng: 100 }]];
    for (const [i, [actual, guess]] of guesses.entries()) {
      await page.waitForFunction(n => document.querySelector("#status").textContent.includes(n + " / 3"), i + 1);
      await page.waitForFunction(() => !document.querySelector("#hints").hidden);
      assert.equal(await card.count(), 0);
      await page.evaluate(point => { window.testMapClick = point; }, guess);
      await page.click("#map");
      // The next start is looked up right after this round.
      await page.evaluate(point => { window.testActual = point; }, guesses[i + 1]?.[0]);
      await page.click("#guess");
      await card.waitFor();
      if (reducedMotion === "no-preference") {
        await page.waitForTimeout(250);
        if (!i) await shot("flash");
        await page.waitForTimeout(1200);
      }
      const text = await card.innerText();
      if (width > 760) assert.match(text, new RegExp(`Ronde ${i + 1} / 3`));
      await clear();
      // Points, distance and total show without scrolling, also on a small phone.
      const bottom = (await card.boundingBox()).y + (await card.boundingBox()).height;
      const sum = await page.locator(".recap-total").boundingBox();
      // The place is random. Allow for the rare name that needs a third line.
      if ((await page.locator(".recap-place").boundingBox()).height < 60) assert.ok(sum.y + sum.height <= bottom + 1, JSON.stringify([sum, bottom]));
      await shot(i + 1);
      const saved = await page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith("somewhere.atlas.v1."))
        .map(key => JSON.parse(localStorage.getItem(key))).sort((a, b) => a.game.round - b.game.round));
      const scores = await page.evaluate(async rows => {
        const { points } = await import("/src/game/game.ts");
        return rows.map(row => points(row.km, row.steps, row.jumpCost, row.game.halfScore));
      }, saved);
      const total = scores.reduce((a, b) => a + b, 0).toLocaleString("nl-NL");
      assert.ok(text.includes(scores.at(-1).toLocaleString("nl-NL")) && text.includes("van 1.000 punten"), text);
      const { km } = saved.at(-1);
      assert.ok(text.includes(km.toLocaleString("nl-NL", { maximumFractionDigits: km < 100 ? 1 : 0 }) + " km"), text);
      assert.match(text, /ernaast · ten /);
      assert.match(text, i < 2 ? /Tussenstand/ : /Eindscore/);
      assert.ok(text.includes(total), text);
      assert.equal(await page.locator(".recap-bars i").count(), 3);
      assert.equal(await page.locator(".recap-rounds li").count(), i < 2 ? 0 : 4);
      if (i < 2) await page.click("#guess");
    }
    // The map ends with every guess, its line and the right place.
    const drawn = () => page.evaluate(() => ({ markers: [...window.calls.markers.values()], lines: [...window.calls.lines.values()], bounds: window.calls.bounds }));
    const points = guesses.flat();
    const all = await drawn();
    const same = (a, b) => assert.deepEqual(a.map(p => p.lat + "," + p.lng).sort(), b.map(p => p.lat + "," + p.lng).sort());
    same(all.markers, points);
    same(all.bounds, points);
    assert.deepEqual(all.lines, guesses.map(([actual, guess]) => [guess, actual]));
    // A row zooms in on its round, the first row goes back.
    const rows = page.locator(".recap-rounds button");
    assert.match(await rows.nth(2).innerText(), /^2\. /);
    await rows.nth(2).click();
    same((await drawn()).bounds, guesses[1]);
    assert.deepEqual(await rows.evaluateAll(all => all.map(row => row.getAttribute("aria-pressed"))), ["false", "false", "true", "false"]);
    await shot("round");
    await rows.first().click();
    same((await drawn()).bounds, points);
    await clear();
    await page.selectOption("#language", "en");
    assert.match(await card.innerText(), /Final score[\s\S]*of 3,000 points/);
    await page.selectOption("#language", "nl");
    await page.keyboard.press("Escape");
    assert.equal(await card.count(), 0);
    assert.match(await page.innerText("#answer"), /km ernaast/);

    if (width > 760) {
      // Within the Netherlands, some 80 km is not close at all.
      await page.goto("about:blank");
      await page.goto(url + "#waar");
      await page.click("#region");
      for (const key of ["K:Europe", "C:NL", "C:NL"]) await page.click(`.map-choice .pick[data-key="${key}"]`);
      await page.waitForSelector(".map-choice[open]", { state: "detached" });
      await page.selectOption("#rounds", "1");
      await page.evaluate(() => { window.useSearch = true; });
      await page.click("#play");
      await page.waitForFunction(() => !document.querySelector("#hints").hidden && !document.querySelector("#game").hidden);
      const start = await page.evaluate(() => window.calls.searches.at(-1).location);
      await page.evaluate(point => { window.testMapClick = point; }, { lat: start.lat - .7, lng: start.lng });
      await page.click("#map");
      await page.click("#guess");
      await card.waitFor();
      assert.match(await card.innerText(), /Op de goede weg/);
      // The card, the line under the map and the scoreboard agree on the scaled points.
      const score = await page.evaluate(async () => {
        const { points } = await import("/src/game/game.ts");
        const rows = Object.keys(localStorage).filter(key => key.startsWith("somewhere.atlas.v1.")).map(key => JSON.parse(localStorage.getItem(key)));
        const { km, steps, jumpCost, game } = rows.find(row => row.game.map === "C:NL");
        return [points(km, steps, jumpCost, game.halfScore), game.halfScore, points(km)];
      });
      assert.ok(score[0] > 150 && score[0] < 250 && score[1] > 15 && score[1] < 20 && score[2] > 700, String(score));
      await page.waitForFunction(value => document.querySelector(".recap-figure b").textContent === String(value), score[0]);
      assert.ok((await page.innerText("#answer")).includes(score[0] + " / 1.000"));
      await page.goto("about:blank");
      await page.goto(url + "#scores");
      const newest = page.locator(".score-games details").first();
      await newest.locator("summary").click();
      await newest.locator(".score-rounds").waitFor();
      assert.equal(await newest.locator(".score-total b").innerText(), String(score[0]));
      assert.ok((await newest.innerText()).includes(score[0] + " / 1.000"));
    }

    await page.goto("about:blank");
    await page.goto(url + "#reeks");
    await page.waitForSelector("#play");
    await page.evaluate(() => { window.useSearch = true; });
    await page.click("#play");
    for (const right of [true, false]) {
      await page.waitForFunction(() => /Bevestig/.test(document.querySelector("#guess").textContent));
      assert.equal(await card.count(), 0);
      const country = await page.evaluate(async () => {
        const { worldAreas } = await import("/src/game/locations.ts");
        return worldAreas[JSON.parse(localStorage.getItem("somewhere.world.recent.v1")).at(-1)].country;
      });
      await page.selectOption("#country", right ? country : country === "FR" ? "DE" : "FR");
      await page.click("#guess");
      await card.waitFor();
      if (reducedMotion === "no-preference") await page.waitForTimeout(1300);
      assert.match(await card.innerText(), right ? /Goed geraden[\s\S]*1\s+land geraden/ : /Reeks voorbij[\s\S]*1\s+land geraden[\s\S]*Jouw gok: /);
      await clear();
      await shot(right ? "right" : "wrong");
      if (right) await page.click("#guess");
    }
    await page.click(".recap-close");
    assert.equal(await card.count(), 0);
    assert.equal(await page.evaluate(() => document.activeElement.id), "guess");
    assert.deepEqual(problems, []);
    await page.close();
    console.log("Round summary", width, "OK");
  }

  // On a low screen or with an enlarged map the card still has room beside or above the map.
  await Promise.all([[568, 320, false], [667, 375, false], [844, 390, false], [800, 500, true], [820, 800, false], [360, 640, true], [820, 1100, true], [1000, 700, true], [1366, 768, true]].map(async ([width, height, large]) => {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: "reduce", locale: "nl-NL" });
    page.setDefaultTimeout(10000);
    await page.route("**/*", route => {
      const target = route.request().url();
      if (target === url + "api/quota") return route.fulfill({ json: { allowed: true, remaining: 50, limit: 60 } });
      return target.startsWith(url) ? route.continue() : route.abort();
    });
    await page.goto(url + "#waar");
    await page.waitForSelector("#play");
    await page.selectOption("#rounds", "3");
    await page.click("#play");
    await page.waitForFunction(() => !document.querySelector("#game").hidden && !document.querySelector("#hints").hidden);
    if (large) await page.click("#expand-map");
    await page.locator("#map").click({ position: { x: 20, y: 20 } });
    await page.click("#guess");
    const card = page.locator(".recap-card");
    await card.waitFor();
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    const name = width + "×" + height;
    if (shots) await page.screenshot({ path: `${shots}/recap-low-${width}.png` });
    const [a, b, sum] = [await card.boundingBox(), await page.locator("#panel").boundingBox(), await page.locator(".recap-total").boundingBox()];
    assert.ok(a.x >= b.x + b.width || a.y + a.height <= b.y + 1, name + " " + JSON.stringify([a, b]));
    // The place is random. Allow for the rare name that needs a third line.
    if ((await page.locator(".recap-place").boundingBox()).height < 60) assert.ok(sum.y + sum.height <= a.y + a.height + 1, name + " " + JSON.stringify([a, sum]));
    for (const figure of await page.locator(".recap-figure").all()) {
      const box = await figure.boundingBox();
      assert.ok(box.x >= a.x && box.x + box.width <= a.x + a.width, name + " " + JSON.stringify([a, box]));
    }
    assert.ok(b.y >= 0 && b.y + b.height <= height, name + " " + JSON.stringify(b));
    // The pins are fitted to the map as it is now, and again after it grows back.
    const fits = () => page.waitForFunction(() => {
      const map = document.querySelector("#map");
      return String(window.calls.fitted) === [map.clientWidth, map.clientHeight].join();
    });
    await fits();
    // A pin twelve metres off reads in metres, on the card and below the map.
    if (width === 1366) {
      await page.evaluate(() => { window.testActual = { lat: 40, lng: 9 }; window.testMapClick = { lat: 40.000108, lng: 9 }; });
      await page.click("#guess");
      await page.waitForFunction(() => /2 \/ 3/.test(document.querySelector("#status").textContent) && !document.querySelector("#hints").hidden);
      await page.locator("#map").click({ position: { x: 20, y: 20 } });
      await page.click("#guess");
      await card.waitFor();
      assert.match(await card.innerText(), /12 m\s+ernaast/);
      assert.match(await page.innerText("#answer"), /12 m ernaast/);
    }
    // Escape closes the card, keeps the map enlarged and returns to the button.
    await page.focus(".recap-close");
    await page.keyboard.press("Escape");
    assert.equal(await card.count(), 0);
    assert.deepEqual(await page.evaluate(() => [document.activeElement.id, document.querySelector("#panel").classList.contains("expanded")]), ["guess", large]);
    await fits();
    await page.close();
  }));
  console.log("Round summary on low screens and large maps OK");
} finally {
  await browser.close();
  await server.close();
}
