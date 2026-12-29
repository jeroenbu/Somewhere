import { chromium } from "playwright-core";
import { createServer } from "vite";
import assert from "node:assert/strict";

const browser = await chromium.launch({ channel: "msedge", headless: true });
const servers = [];
const errors = [];

async function player(width, height) {
  const server = await createServer({
    mode: "demo",
    cacheDir: "node_modules/.vite-group-" + servers.length,
    server: { port: 0, strictPort: false, hmr: false },
  });
  servers.push(server);
  await server.listen();
  const url = server.resolvedUrls.local[0];
  const page = await browser.newPage({ viewport: { width, height } });
  page.setDefaultTimeout(15000);
  page.on("pageerror", e => errors.push(e.message));
  // STUN gebruikt UDP en valt buiten page.route. Controleer de configuratie
  // en geef alleen lokale kandidaten door aan de echte WebRTC-verbinding.
  await page.addInitScript(() => {
    window.serversUsed = [];
    window.RTCPeerConnection = class extends RTCPeerConnection {
      constructor(config) {
        window.serversUsed.push(config.iceServers);
        super({ ...config, iceServers: [] });
      }
    };
  });
  await page.route("**/*", route => {
    if (route.request().url().startsWith(url)) return route.continue();
    errors.push("Onverwacht netwerkverzoek");
    return route.abort();
  });
  await page.goto(url + "#groep");
  await page.waitForSelector("#g-invite");
  assert.equal(await page.isVisible("#g-stun"), false);
  assert.deepEqual(await page.evaluate(() => window.serversUsed), []);
  return page;
}

async function pair(host, guest) {
  await host.click("#g-invite");
  await host.waitForSelector("#g-code");
  await guest.click("#g-join");
  await guest.fill("#g-input", await host.inputValue("#g-code"));
  await guest.click("#g-connect");
  await guest.waitForSelector("#g-code");
  await host.fill("#g-input", await guest.inputValue("#g-code"));
  await host.click("#g-connect");
  await host.waitForSelector("#g-start");
  await guest.waitForSelector("#g-leave");
}

try {
  const host = await player(1366, 768);
  const guest = await player(390, 844);
  const third = await player(1366, 768);
  await third.click("#g-advanced summary");
  await third.fill("#g-stun", "");
  await guest.click("#g-join");
  await guest.fill("#g-input", "ongeldig");
  await guest.click("#g-connect");
  await guest.waitForSelector("#g-join");
  assert.match(await guest.innerText("#g-status"), /Controleer/);
  await pair(host, guest);
  await pair(host, third);
  for (const page of [host, guest]) {
    assert.deepEqual(await page.evaluate(() => window.serversUsed.at(-1)),
      [{ urls: "stun:stun.cloudflare.com:3478" }]);
  }
  assert.deepEqual(await third.evaluate(() => window.serversUsed), [[]]);
  await host.click("#g-practice");
  for (const [index, page] of [host, guest, third].entries()) {
    await page.waitForSelector("#g-map svg");
    assert(await page.isDisabled("#g-guess"));
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.click("#g-map svg", { position: { x: 50 + index * 75, y: 60 } });
    await page.click("#g-guess");
    assert(await page.isDisabled("#g-guess"));
    if (index < 2) assert.equal(await host.innerText("#g-result"), "");
  }
  for (const page of [host, guest, third]) {
    await page.waitForSelector("#g-result li");
    assert.match(await page.innerText("#g-status"), /Texel/);
    assert.equal(await page.locator("#g-result li").count(), 3);
    assert.equal(await page.locator("#g-map circle").count(), 4);
    assert.match(await page.innerText("#g-result"), /Jij · .+ km/);
  }
  await host.click("#g-next");
  for (const page of [host, guest, third]) {
    await page.waitForSelector("#g-photo img");
    assert.equal(await page.getAttribute("#g-photo img", "data-print"),
      await host.getAttribute("#g-photo img", "data-print"));
  }
  for (const page of [host, guest]) {
    await page.click("#g-map svg");
    await page.click("#g-guess");
  }
  assert.equal(await host.innerText("#g-result"), "");
  await third.click("#g-leave");
  for (const page of [host, guest]) {
    await page.waitForSelector("#g-result a");
    assert.equal(await page.locator("#g-result li").count(), 2);
    assert.equal(await page.evaluate(() => localStorage.length), 2);
  }
  assert.deepEqual(errors, []);
  console.log("Drie lokale servers en drie spelers via WebRTC OK");
} finally {
  await browser.close();
  for (const server of servers) await server.close();
}
