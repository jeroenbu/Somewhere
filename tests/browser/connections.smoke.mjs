import { chromium } from "playwright-core";
import { createServer } from "vite";
import assert from "node:assert/strict";
import { signalingServer } from "../../server/signaling.mjs";

const service = signalingServer();
const app = await createServer({
  mode: "demo",
  cacheDir: "node_modules/.vite-short-codes",
  server: { port: 0, strictPort: false, hmr: false },
});
const browser = await chromium.launch({ channel: "msedge", headless: true });
const errors = [];
try {
  await new Promise(resolve => service.listen(0, "127.0.0.1", resolve));
  const endpoint = "http://127.0.0.1:" + service.address().port;
  await app.listen();
  const url = app.resolvedUrls.local[0];
  async function player(width, height) {
    const page = await browser.newPage({ viewport: { width, height } });
    page.setDefaultTimeout(10000);
    page.on("pageerror", e => errors.push(e.message));
    await page.route("**/*", route => {
      const target = route.request().url();
      if (target.startsWith(url) || target.startsWith(endpoint + "/")) return route.continue();
      errors.push("Unexpected network request");
      return route.abort();
    });
    await page.goto(url + "#groep");
    await page.click("#g-advanced summary");
    await page.fill("#g-stun", "");
    await page.fill("#g-service", endpoint);
    return page;
  }
  const host = await player(1366, 768);
  const guest = await player(390, 844);
  await host.click("#g-invite");
  await host.waitForSelector("#g-code");
  const code = await host.inputValue("#g-code");
  assert.match(code, /^[A-Z2-9]{6}$/);
  await guest.click("#g-join");
  await guest.fill("#g-input", code.toLowerCase());
  await guest.click("#g-connect");
  for (const page of [host, guest]) {
    await page.waitForSelector("#g-players span:nth-child(2)");
    assert.equal(await page.inputValue("#g-code"), "");
    assert.equal(await page.inputValue("#g-input"), "");
  }
  await host.click("#g-invite");
  await host.waitForSelector("#g-code");
  await host.click("#g-cancel");
  await host.waitForSelector("#g-invite");
  await host.click("#g-practice");
  for (const page of [host, guest]) {
    await page.click("#g-map svg");
    await page.click("#g-guess");
  }
  for (const page of [host, guest]) await page.waitForSelector("#g-result li:nth-child(2)");
  const other = await player(390, 844);
  await other.click("#g-join");
  await other.fill("#g-input", code);
  await other.click("#g-connect");
  await other.waitForSelector("#g-invite");
  assert.match(await other.innerText("#g-connect-status"), /Controleer de koppeldienst/);
  assert.deepEqual(errors, []);
  console.log("Short code, practice round, cancellation and single use OK");
} finally {
  await browser.close();
  await app.close();
  service.close();
}
