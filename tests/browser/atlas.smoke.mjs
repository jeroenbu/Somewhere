import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { createServer } from "vite";

const server = await createServer({
  mode: "demo",
  cacheDir: "node_modules/.vite-smoke-atlas",
  server: { port: 0, strictPort: false, hmr: false },
});
const browser = await chromium.launch({ channel: "msedge", headless: true });
try {
  await server.listen();
  const url = server.resolvedUrls.local[0];
  for (const viewport of [{ width: 1366, height: 768 }, { width: 390, height: 844 }]) {
    const page = await browser.newPage({ viewport });
    page.setDefaultTimeout(5000);
    await page.route("**/*", (route) =>
      route.request().url().startsWith(url) ? route.continue() : route.abort(),
    );
    await page.goto(url + "#atlas");
    assert.match(await page.innerText(".log-empty"), /eerste ronde/);
    await page.evaluate(async () => {
      const { saveVisit } = await import("/src/atlas.ts");
      localStorage.setItem("ander", "bewaren");
      saveVisit({ title: "Eiland", actual: { lat: 53, lng: 5 }, year: 1975 });
      saveVisit({
        title: "Haven",
        actual: { lat: 0, lng: 179 },
        guess: { lat: 0, lng: -179 },
        km: 222.39,
        year: 1950,
        guessedYear: 1952,
        note: "<b>Getij</b>",
      });
    });
    await page.reload();
    await page.getByRole("button", { name: /^Haven/ }).click();
    assert.equal(await page.innerText(".travel-log h2"), "Haven");
    assert.equal(await page.innerText(".log-note"), "<b>Getij</b>");
    assert.match(await page.innerText(".log-result"), /222,4 km/);
    assert.doesNotMatch(await page.innerText(".log-result"), /1950|1952/);
    // Switching language redraws the rounds and keeps the selected one.
    await page.getByRole("button", { name: /^Eiland/ }).click();
    await page.getByRole("button", { name: /^Haven/ }).click();
    const date = await page.innerText(".travel-log li small >> nth=0");
    await page.selectOption("#language", "de");
    assert.match(await page.innerText(".log-result"), /222,4 km (?!ernaast)/);
    assert.equal(await page.innerText(".travel-log h2"), "Haven");
    assert.notEqual(await page.innerText(".travel-log li small >> nth=0"), date);
    await page.selectOption("#language", "nl");
    assert.equal(await page.locator(".travel-log circle").count(), 3);
    assert.equal((await page.getAttribute(".travel-log g path", "d")).match(/M/g).length, 2);
    for (const flag of ["favorite", "wishlist"]) {
      const toggle = page.locator(`[data-flag="${flag}"]`);
      assert.equal(await toggle.getAttribute("aria-pressed"), "false");
      // On desktop the controls start below the map, outside the viewport.
      // Separate scrolling from input so a slow CI frame cannot consume the click budget.
      await toggle.scrollIntoViewIfNeeded();
      await toggle.click({ timeout: 15000 });
      assert.equal(await toggle.getAttribute("aria-pressed"), "true", flag);
    }
    await page.reload();
    for (const filter of ["favorite", "wishlist"]) {
      await page.selectOption(".travel-log select", filter);
      assert.equal(await page.locator("li").count(), 1);
      assert.equal(await page.innerText(".travel-log h2"), "Haven");
    }
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const downloaded = page.waitForEvent("download");
    await page.click(".log-export");
    const stream = await (await downloaded).createReadStream();
    let data = "";
    for await (const chunk of stream) data += chunk;
    assert.equal(JSON.parse(data).length, 2);
    page.once("dialog", (dialog) => dialog.dismiss());
    await page.click(".log-clear");
    assert.equal(await page.locator("li").count(), 1);
    page.once("dialog", (dialog) => dialog.accept());
    await page.click(".log-clear");
    await page.reload();
    assert.match(await page.innerText(".log-empty"), /eerste ronde/);
    assert.equal(await page.evaluate(() => localStorage.getItem("ander")), "bewaren");
    await page.evaluate(async () => {
      const { saveVisit } = await import("/src/atlas.ts");
      Storage.prototype.setItem = () => { throw Error("Storage unavailable"); };
      saveVisit({ title: "Test" });
    });
    assert.match(await page.innerText(".log-warning"), /niet bewaard/);
    await page.reload();
    await page.evaluate(async () => {
      const { saveVisit } = await import("/src/atlas.ts");
      saveVisit({ title: "Omgeving van Berlin · Duitsland", world: { place: "Berlin", country: "DE" } });
      localStorage.setItem("somewhere.starts.v1", "[{}]");
      localStorage.setItem("somewhere.world.recent.v1", "[4]");
      localStorage.setItem("somewhere.curated.recent.v1", '["Old"]');
    });
    await page.goto(url + "?lang=en#atlas");
    await page.waitForSelector(".travel-log li");
    assert.match(await page.innerText(".travel-log h2"), /Berlin.*Germany/);
    page.once("dialog", dialog => dialog.accept());
    await page.click(".log-reset");
    assert.deepEqual(await page.evaluate(() => ["starts.v1","world.recent.v1","curated.recent.v1"]
      .map(k => localStorage.getItem("somewhere." + k))), [null, null, "[]"]);
    assert.equal(await page.locator("li").count(), 1);
    await page.close();
    console.log("Atlas", viewport.width, "OK");
  }
} finally {
  await browser.close();
  await server.close();
}
