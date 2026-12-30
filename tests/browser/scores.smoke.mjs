import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { launch } from "./browser.mjs";
import { createServer } from "vite";

const server = await createServer({
  mode: "demo", cacheDir: "node_modules/.vite-scores", server: { port: 0, strictPort: false, hmr: false },
  define: { "import.meta.env.VITE_GOOGLE_MAPS_KEY": JSON.stringify("test") },
  resolve: { alias: { "@googlemaps/js-api-loader": fileURLToPath(new URL("./maps.mock.mjs", import.meta.url)) } },
});
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await launch();
const saved = page => page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith("somewhere.atlas.v1."))
  .map(key => JSON.parse(localStorage.getItem(key))).sort((a, b) => a.played.localeCompare(b.played)));
try {
  for (const width of [1366, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 844 }, locale: "nl-NL" });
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
    await page.clock.install({ time: new Date("2026-03-01T12:00:00Z") });
    // The app reloads itself when only the route changes, so start each page afresh.
    const visit = async route => {
      await page.goto("about:blank");
      await page.goto(url + "#" + route);
    };
    await visit("");
    await page.click('a[href="#scores"]');
    await page.waitForSelector(".scoreboard h1");
    assert.match(await page.innerText(".scoreboard .log-empty"), /eerste Street View-ronde/);
    assert.ok(await page.isHidden(".score-tools"));

    // One guess, one round that runs out of time and one round left unplayed.
    await visit("waar");
    await page.waitForSelector("#play");
    await page.evaluate(() => { window.testActual = { lat: 52.37, lng: 4.9 }; });
    await page.selectOption("#rounds", "3");
    await page.selectOption("#movement", "turn");
    await page.selectOption("#difficulty select", "easy");
    await page.selectOption("#format-timer", "30");
    await page.selectOption("#format-budget", "500");
    await page.click("#play");
    await page.waitForSelector("#game:not([hidden])");
    await page.click("#map");
    await page.click("#guess");
    await page.clock.runFor(1000);
    // The next start needs its own point, or it counts as recently visited.
    await page.evaluate(() => { window.useSearch = true; });
    await page.click("#guess");
    await page.waitForFunction(() => /2/.test(document.querySelector("#status").textContent) && !document.querySelector("#hints").hidden);
    await page.clock.runFor(31000);
    const rows = await saved(page);
    assert.equal(rows.length, 2);
    assert.equal(rows[0].game.id, rows[1].game.id);
    // Google's coordinates may not be kept, only our own search point and the panorama ID.
    const { near } = rows[0];
    assert.ok(Number.isFinite(near.lat) && Number.isFinite(near.lng));
    assert.ok(!("actual" in rows[0]) && !("actual" in rows[1]));
    assert.ok(!(await page.evaluate(() => JSON.stringify({ ...localStorage }))).includes("52.37"));
    assert.deepEqual(rows.map(row => row.game.round), [1, 2]);
    assert.deepEqual([rows[1].km, rows[1].guess], [undefined, undefined]);
    assert.deepEqual([rows[0].pano, typeof rows[1].pano], ["test", "string"]);
    const { id, round, ...settings } = rows[0].game;
    assert.ok(id && round);
    assert.deepEqual(settings, { kind: "solo", rounds: 3, movement: "turn", map: "Wereld", mapName: "Wereld",
      level: "easy", format: "classic", timer: 30, budget: 500 });

    // A right and a wrong country make one finished streak.
    await visit("reeks");
    await page.evaluate(() => { window.useSearch = true; });
    await page.click("#play");
    for (const right of [true, false]) {
      await page.waitForSelector("#country");
      await page.waitForFunction(() => /Bevestig/.test(document.querySelector("#guess").textContent));
      const country = await page.evaluate(async () => {
        const { worldAreas } = await import("/src/game/locations.ts");
        return worldAreas[JSON.parse(localStorage.getItem("somewhere.world.recent.v1")).at(-1)].country;
      });
      await page.selectOption("#country", right ? country : country === "FR" ? "DE" : "FR");
      await page.clock.runFor(1000);
      await page.click("#guess");
      if (right) await page.click("#guess");
    }
    assert.match(await page.innerText("#answer"), /Reeks voorbij/);

    // A round from before the scoreboard, and markup in stored text that must stay text.
    await page.evaluate(() => {
      const row = { individual: true, km: 0, hints: 0, favorite: false, wishlist: false, actual: { lat: 52.6, lng: 6.0 } };
      // Damaged details must not keep the round from opening.
      localStorage.setItem("somewhere.atlas.v1.old", JSON.stringify({ ...row, clue: 5, regionNames: 1, steps: "x", title: "<b>Zwolle</b>", played: "2025-01-01T10:00:00Z" }));
      localStorage.setItem("somewhere.atlas.v1.bad", "{");
    });
    await visit("scores");
    await page.waitForSelector(".score-games > li");
    const games = page.locator(".score-games > li");
    assert.equal(await games.count(), 3);
    assert.match(await page.innerText(".scoreboard .log-status"), /Onleesbare/);
    assert.match(await games.nth(0).innerText(), /^1\s+land geraden[\s\S]*Landenreeks/);
    assert.match(await games.nth(1).innerText(), /van 3\.000 punten[\s\S]*Waar ben ik\? · Wereld[\s\S]*Makkelijk · stad · Op de plek[\s\S]*Tijd per ronde 30 s[\s\S]*2 van 3 rondes gespeeld/);
    assert.match(await games.nth(2).innerText(), /1\.000[\s\S]*Eerdere ronde/);

    const open = games.nth(1);
    await open.locator("summary").click();
    await open.locator(".score-rounds").waitFor();
    assert.match(await open.locator(".score-settings").innerText(), /Rondkijken\s+Op de plek/);
    assert.equal(await open.locator(".score-rounds li").count(), 2);
    const first = open.locator(".score-rounds li").first();
    assert.match(await first.innerText(), /km ernaast/);
    assert.ok((await first.innerText()).includes("≈ " + near.lat.toFixed(2) + ", " + near.lng.toFixed(2)));
    assert.match(await open.locator(".score-rounds li").last().innerText(), /Geen gok · 0 punten/);
    const link = first.locator("a");
    assert.equal(await link.getAttribute("href"),
      `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${near.lat}%2C${near.lng}&heading=0&pitch=0&pano=test`);
    assert.deepEqual([await link.getAttribute("target"), await link.getAttribute("rel")], ["_blank", "noopener noreferrer"]);
    assert.ok((await link.boundingBox()).height >= 24);
    // Voice control needs the visible words in the accessible name.
    assert.match(await link.getAttribute("aria-label"), /^Bekijk in Street View: .+ \(nieuw tabblad\)$/);
    // Changing the language keeps the open game open.
    await page.selectOption("#language", "en");
    assert.match(await open.innerText(), /of 3,000 points[\s\S]*View in Street View/i);
    await page.selectOption("#language", "nl");
    assert.ok(await open.locator("details").evaluate(node => node.open));

    await games.nth(0).locator("summary").click();
    await games.nth(0).locator(".score-rounds").waitFor();
    assert.match(await games.nth(0).innerText(), /Goed geraden[\s\S]*Fout geraden · Jouw gok: /);
    await games.nth(2).locator("summary").click();
    await games.nth(2).locator(".score-rounds").waitFor();
    assert.match(await games.nth(2).innerText(), /<b>Zwolle<\/b>[\s\S]*km ten \w+ van .+ \(Nederland\)[\s\S]*52\.60000, 6\.00000/);
    assert.match(await games.nth(2).innerText(), /instellingen niet bewaard/);

    const [type, order] = await page.locator(".score-tools select").all();
    await order.selectOption("best");
    assert.match(await games.nth(0).innerText(), /Eerdere ronde/);
    await type.selectOption("streak");
    assert.equal(await games.count(), 1);
    await type.selectOption("");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    if (process.env.SCORES_SHOT) await page.screenshot({ path: `${process.env.SCORES_SHOT}/scores-${width}.png`, fullPage: true });

    // Many games arrive in batches and focus moves on to the first new one.
    await page.evaluate(() => {
      for (let i = 0; i < 40; i++) localStorage.setItem("somewhere.atlas.v1.many" + i, JSON.stringify({
        title: "Test", km: i, individual: true, played: new Date(Date.UTC(2024, 0, i + 1)).toISOString(),
        game: { id: "many" + i, kind: "daily", round: 1, rounds: 1 } }));
    });
    await page.reload();
    await page.waitForSelector(".score-games > li");
    assert.equal(await games.count(), 25);
    await page.click(".score-more");
    assert.equal(await games.count(), 43);
    assert.ok(await games.nth(25).locator("summary").evaluate(node => node === document.activeElement));
    assert.ok(await page.isHidden(".score-more"));
    assert.deepEqual(problems, []);
    await page.close();
    console.log("Scoreboard", width, "OK");
  }
} finally {
  await browser.close();
  await server.close();
}
