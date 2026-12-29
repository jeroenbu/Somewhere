import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { createServer } from "vite";

// Language and theme controls keep one place on every page, with one Menu button.
const server = await createServer({ mode: "demo", cacheDir: "node_modules/.vite-header",
  server: { port: 0, strictPort: false, hmr: false } });
const browser = await chromium.launch({ channel: "msedge", headless: true });
try {
  await server.listen();
  const url = server.resolvedUrls.local[0];
  for (const width of [1366, 820, 390, 340]) {
    const page = await browser.newPage({ viewport: { width, height: 800 } });
    await page.route("**/*", route => route.request().url().startsWith(url) ? route.continue() : route.abort());
    const places = new Map();
    for (const route of ["", "waar", "reeks", "gebieden", "metagids", "atlas", "groep", "uitdaging", "instellingen", "oefenen"]) {
      await page.goto(url + "#" + route);
      await page.waitForSelector(route ? "#back:not([hidden])" : "#menu:not([hidden])");
      const place = await page.evaluate(() => JSON.stringify(["#language", "#themes"].map(selector => {
        const box = document.querySelector(selector).getBoundingClientRect();
        return [box.x, box.y, box.width, box.height].map(Math.round);
      })));
      places.set(place, [...places.get(place) ?? [], route || "menu"]);
      assert.equal(await page.getByText("← Menu", { exact: true }).locator("visible=true").count(), route ? 1 : 0, `One Menu button on ${route || "menu"}`);
      if (route) {
        const back = await page.locator("#back").boundingBox();
        assert.ok(back.x < width / 2, "The Menu button sits on the left");
      }
    }
    assert.equal(places.size, 1, `Header controls move at ${width}px: ${JSON.stringify([...places.values()])}`);
    await page.close();
  }
  console.log("Header controls stay in place on every page");
} finally {
  await browser.close();
  await server.close();
}
