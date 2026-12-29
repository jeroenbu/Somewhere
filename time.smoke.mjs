import { chromium } from "playwright-core";
import { createServer } from "vite";
import assert from "node:assert/strict";
import { archive } from "./history/archive.ts";

const server = await createServer({
  mode: "demo",
  cacheDir: "node_modules/.vite-smoke-time",
  server: { port: 0, strictPort: false, hmr: false },
});
const browser = await chromium.launch({ channel: "msedge", headless: true });
const errors = [];
let daily;

async function play(url, route, width, height) {
  const page = await browser.newPage({ viewport: { width, height } });
  page.setDefaultTimeout(6000);
  page.on("pageerror", e => errors.push(e.message));
  await page.route("**/*", request => {
    const target = request.request().url();
    if (target.startsWith(url) && !target.startsWith(url + "api/")) return request.continue();
    errors.push("Unexpected network request");
    return request.abort();
  });
  await page.goto(url + "#" + route);
  const photo = page.locator(".album-print img");
  await photo.evaluate(img => img.decode());
  const id = Number(await photo.getAttribute("data-print"));
  const expected = archive.find(p => p.id === id);
  if (route === "vandaag") {
    daily ??= id;
    assert.equal(id, daily);
  }
  await page.click(".album-print");
  await page.click(".album dialog button");
  await page.fill("#album-year", String(expected.year));
  if (route !== "tijd") {
    assert(await page.isDisabled(".album form button"));
    await page.click(".album-map svg");
  }
  assert.equal(await page.innerText(".album-answer"), "");
  await page.click(".album form button");
  const text = await page.innerText(".album-answer");
  assert(text.includes(expected.title) && text.includes("precies goed"));
  assert.equal(text.includes("km ernaast"), route !== "tijd");
  assert.equal(await page.getAttribute(".album-answer small a", "href"), expected.source);
  if (route === "tijd") {
    await page.click(".album-answer button");
    assert.notEqual(Number(await photo.getAttribute("data-print")), id);
    await page.click(".album-switch");
    for (const count of [5, 2]) {
      if (count === 2) await page.click(".album-pair");
      const tiles = page.locator(".album-line button");
      assert.equal(await tiles.count(), count);
      for (let i = 0; i < count; i++) await tiles.nth(i).click();
      await tiles.first().click();
      assert(await page.isDisabled(".album .action"));
      await tiles.first().click();
      await page.click(".album .action");
      const years = (await page.locator(".album-line b").allTextContents())
        .map(label => Number(label.slice(-4)));
      assert.equal(years.length, count);
      assert.deepEqual(years, years.toSorted((a, b) => a - b));
    }
  }
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.close();
  console.log(route, width, "OK");
}

try {
  await server.listen();
  for (const route of ["tijd", "combinatie", "vandaag"]) {
    await play(server.resolvedUrls.local[0], route, 1366, 768);
    await play(server.resolvedUrls.local[0], route, 390, 844);
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await server.close();
}
