import { launch } from "./browser.mjs";
import { createServer } from "vite";
import assert from "node:assert/strict";

const server = await createServer({ mode: "demo", cacheDir: "node_modules/.vite-formats",
  server: { port: 0, hmr: false } });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await launch();
try {
  for (const width of [360, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 780 } });
    page.setDefaultTimeout(5000);
    await page.route("**/*", route => {
      const target = route.request().url();
      if (target === url) return route.fulfill({ contentType: "text/html",
        body: '<!doctype html><div id="game"><div id="settings"></div><div id="panel"><div id="answer"></div></div></div>' });
      return target.startsWith(url) ? route.continue() : route.abort();
    });
    await page.goto(url);
    await page.clock.install();
    await page.evaluate(async () => {
      await import("/src/style.css");
      const { createFormats } = await import("/src/formats/index.ts");
      window.formats = createFormats();
      formats.setup(document.querySelector("#settings"));
      window.expirations = 0;
      window.ticks = [];
      // Inspect the synthesised effects without playing them on the test machine.
      AudioBufferSourceNode.prototype.start = function () {
        window.ticks.push(this.buffer.getChannelData(0).slice(0, 30).join(","));
      };
      await formats.prepare();
      // Pins in Amsterdam, Zeeland, Paris, Berlin and at sea.
      window.pins = { NH: { lat: 52.37, lng: 4.9 }, ZE: { lat: 51.5, lng: 3.85 }, FR: { lat: 48.86, lng: 2.35 }, DE: { lat: 52.52, lng: 13.4 }, sea: { lat: 30, lng: -40 } };
      window.zooms = [];
      window.stage = pin => { formats.place(pins[pin]); return [formats.ready(), formats.action(), formats.submit(pins[pin])]; };
      window.begin = () => formats.begin({ country: "NL", province: "Noord-Holland" },
        { lat: 0, lng: 0 }, () => expirations++, "world", { refresh() {}, zoom: (bounds, keep) => zooms.push(!!bounds && keep) });
      window.finish = last => formats.finish({ title: "Test", km: 53, hints: 2, steps: 3, last });
    });
    await page.evaluate(async () => {
      document.querySelector("#format-mode").value = "zoom";
      await formats.prepare();
    });
    await page.selectOption("#format-mode", "zoom");
    await page.selectOption("#format-budget", "100");
    await page.evaluate(() => begin());
    // One pin can answer every stage. Each step names what it locks in.
    assert.deepEqual(await page.evaluate(() => stage("sea")), [false, "Zet je speld in het juiste werelddeel", false]);
    assert.match(await page.innerText(".format-stage"), /Werelddeel\s+Zet je speld in het juiste werelddeel/);
    for (const name of ["Europa", "Nederland", "Noord-Holland"])
      assert.deepEqual(await page.evaluate(() => stage("NH")), [true, "Bevestig " + name, false]);
    assert.deepEqual(await page.evaluate(() => zooms.splice(0)), [true, true, true]);
    assert.match(await page.innerText(".format-round"), /✓ Werelddeel: Europa · ✓ Land: Nederland · ✓ Provincie: Noord-Holland · Kies nu de exacte plek/);
    assert.equal(await page.evaluate(() => formats.submit({ lat: 0, lng: 1 })), true);
    await page.evaluate(() => finish(false));
    assert.match(await page.innerText(".format-results"), /3\/3.*47 km/);
    // A new round forgets the last result, also when the language changes.
    await page.evaluate(async () => {
      begin();
      const { setLanguage } = await import("/src/i18n/i18n.ts");
      setLanguage("en");
      window.leak = document.querySelector(".format-news").textContent;
      setLanguage("nl");
      formats.dispose();
    });
    assert.equal(await page.evaluate(() => leak), "");
    // A map that gives everything away leaves only the pin and no count.
    await page.evaluate(() => formats.begin({ country: "NL", province: "Zeeland" }, { lat: 0, lng: 0 }, () => {}, "region"));
    assert.equal(await page.locator(".format-stage *").count(), 0);
    assert.match(await page.innerText(".format-round"), /Kies nu de exacte plek/);
    assert.equal(await page.evaluate(() => formats.submit({ lat: 0, lng: 1 })), true);
    await page.evaluate(() => { finish(true); });
    assert.doesNotMatch(await page.innerText(".format-results"), /Inzoomen 0/);
    // A wrong country shows the right one and drops the pin. The next stage then looks there.
    await page.evaluate(() => { begin(); stage("FR"); stage("FR"); });
    assert.deepEqual(await page.evaluate(() => zooms.splice(0)), [true, false]);
    assert.match(await page.innerText(".format-round"), /✓ Werelddeel: Europa · ✗ Land: Nederland/);
    assert.match(await page.innerText(".format-stage"), /Provincie\s+Zet je speld in de juiste streek/);
    assert.deepEqual(await page.evaluate(() => stage("DE")), [false, "Zet je speld hier: Nederland", false]);
    assert.match(await page.innerText(".format-stage"), /Zet je speld hier: Nederland/);
    assert.deepEqual(await page.evaluate(() => stage("ZE")), [true, "Bevestig Zeeland", false]);
    assert.match(await page.innerText(".format-round"), /✗ Provincie: Noord-Holland · Kies nu/);
    await page.evaluate(() => { formats.submit({ lat: 0, lng: 1 }); finish(false); });
    assert.match(await page.innerText(".format-results"), /Inzoomen 1\/3 · Werelddeel · Europa → Europa · Land · Frankrijk → Nederland · Provincie · Zeeland → Noord-Holland/);
    await page.selectOption("#format-mode", "temperature");
    await page.selectOption("#format-timer", "30");
    await page.evaluate(() => {
      formats.prepareClock();
      begin();
      formats.submit({ lat: 0, lng: 60 });
    });
    // The first guess already says how warm it is.
    const banner = page.locator(".format-banner");
    assert.match(await banner.innerText(), /IJskoud\s+Verplaats je speld: warmer of kouder\?/);
    assert.match(await page.innerText(".format-stage"), /Gok 1\s+IJskoud/);
    await page.evaluate(() => formats.submit({ lat: 0, lng: 2 }));
    assert.match(await banner.innerText(), /Warmer!\s+Nu: warm/);
    assert.match(await page.innerText(".format-round"), /Gok 3\/4 · De laatste gok telt\s+Gok 2\s+Warmer · warm/);
    await page.evaluate(() => formats.place({ lat: 0, lng: 9 }));
    assert.equal(await banner.count(), 0);
    assert.match(await page.innerText(".format-stage"), /Warmer · warm/);
    await page.evaluate(() => formats.submit({ lat: 0, lng: 9 }));
    assert.match(await banner.innerText(), /Kouder!\s+Nu: koud/);
    assert.doesNotMatch(await page.innerText(".format-stage"), /km/);
    await page.evaluate(async () => (await import("/src/i18n/i18n.ts")).setLanguage("en"));
    assert.equal(await page.innerText(".format-results"), "");
    const timer = page.locator(".countdown");
    assert.match(await timer.innerText(), /0:30/);
    await page.clock.fastForward(20000);
    const urgency = () => timer.evaluate(node => parseFloat(node.style.getPropertyValue("--urgency")));
    const initial = await urgency();
    assert.ok(initial > 0);
    await page.clock.runFor(1000);
    assert.ok(await urgency() > initial);
    assert.equal(await page.evaluate(() => new Set(ticks).size), 2);
    await page.click(".countdown button");
    const count = await page.evaluate(() => ticks.length);
    await page.clock.runFor(1000);
    assert.equal(await page.evaluate(() => ticks.length), count);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.clock.runFor(1000);
    assert.equal(await timer.evaluate(node => node.getAnimations().length), 0);
    await page.clock.fastForward(31000);
    assert.ok(await timer.isHidden());
    assert.equal(await page.evaluate(() => ticks.length), count);
    await page.clock.fastForward(31000);
    assert.equal(await page.evaluate(() => expirations), 1);
    await page.evaluate(() => finish(true));
    assert.match(await page.innerText(".format-results"), /Time up.*Over budget 6 km/);
    await page.click(".format-results summary");
    assert.equal(await page.locator(".format-results li").count(), 2);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.selectOption("#format-timer", "300");
    await page.selectOption("#format-budget", "500");
    await page.evaluate(() => begin());
    await page.click(".countdown button");
    await page.clock.fastForward(300100);
    assert.equal(await page.evaluate(() => new Set(ticks).size), 3);
    assert.equal(await page.evaluate(() => expirations), 2);
    await page.evaluate(() => formats.finish({ title: "Test", km: 0, missed: true, steps: 0, hints: 1, last: true }));
    await page.click(".format-results summary");
    const missed = await page.innerText(".format-results");
    assert.match(missed, /Distance budget failed/);
    assert.match(missed, /No guess · 0 points/);
    assert.doesNotMatch(missed, /km/);
    await page.evaluate(() => { begin(); formats.dispose(); });
    await page.clock.fastForward(310000);
    assert.equal(await page.evaluate(() => expirations), 2);
    await page.evaluate(async () => {
      location.hash = "oefenen";
      document.body.innerHTML = `<div id="settings" hidden></div><div id="panel"><div id="answer"></div></div>`;
      window.formats = (await import("/src/formats/index.ts")).createFormats();
      begin();
    });
    await page.click(".format-round summary");
    await page.selectOption("#format-mode", "temperature");
    await page.click(".formats button");
    assert.equal(await page.evaluate(() => formats.submit({ lat: 0, lng: 1 })), false);
    assert.match(await page.innerText(".format-round"), /Guess 2/);
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
