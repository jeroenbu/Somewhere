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
        body: '<!doctype html><div id="settings"></div><div id="panel"><div id="answer"></div></div>' });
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
      window.begin = () => formats.begin({ country: "NL", province: "Noord-Holland" },
        { lat: 0, lng: 0 }, () => expirations++);
      window.finish = last => formats.finish({ title: "Test", km: 53, hints: 2, steps: 3, last });
    });
    await page.selectOption("#format-mode", "zoom");
    await page.selectOption("#format-budget", "100");
    await page.evaluate(() => begin());
    for (const value of ["Europe", "NL", "Noord-Holland"]) {
      assert.equal(await page.evaluate(() => formats.submit({ lat: 0, lng: 1 })), false);
      if (value === "Noord-Holland") await page.fill(".format-round input", value);
      else await page.selectOption(".format-round select", value);
      await page.click(".format-round button");
    }
    assert.equal(await page.evaluate(() => formats.submit({ lat: 0, lng: 1 })), true);
    await page.evaluate(() => finish(false));
    assert.match(await page.innerText(".format-results"), /3\/3.*47 km/);
    // A map that gives everything away leaves only the pin and no count.
    await page.evaluate(() => formats.begin({ country: "NL", province: "Zeeland" }, { lat: 0, lng: 0 }, () => {}, "region"));
    assert.equal(await page.locator(".format-round select, .format-round input").count(), 0);
    assert.match(await page.innerText(".format-round"), /Kies nu de exacte plek/);
    assert.equal(await page.evaluate(() => formats.submit({ lat: 0, lng: 1 })), true);
    await page.evaluate(() => { finish(true); });
    assert.doesNotMatch(await page.innerText(".format-results"), /Inzoomen 0/);
    // The question names the level of the chosen country and never hints at the right one.
    for (const [chosen, caption] of [["FR", "Departement"], ["DE", "Regio of provincie"]]) {
      await page.evaluate(() => begin());
      for (const value of ["Europe", chosen]) {
        await page.selectOption(".format-round select", value);
        await page.click(".format-round button");
      }
      assert.equal(await page.innerText(".format-round label span"), caption);
    }
    await page.evaluate(() => { begin(); });
    for (const value of ["Europe", "NL"]) {
      await page.selectOption(".format-round select", value);
      await page.click(".format-round button");
    }
    await page.fill(".format-round input", "Zeeland");
    await page.click(".format-round button");
    await page.evaluate(() => { formats.submit({ lat: 0, lng: 1 }); finish(false); });
    await page.selectOption("#format-mode", "temperature");
    await page.selectOption("#format-timer", "30");
    await page.evaluate(() => {
      formats.prepareClock();
      begin();
      formats.submit({ lat: 0, lng: 3 });
      formats.submit({ lat: 0, lng: 2 });
    });
    assert.match(await page.innerText(".format-round"), /Warmer/);
    assert.doesNotMatch(await page.innerText(".format-round [role=status]"), /Warmer.*km/);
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
