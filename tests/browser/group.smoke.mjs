import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import assert from "node:assert/strict";

const browser = await chromium.launch({ channel: "msedge", headless: true });
const servers = [];
const errors = [];

async function player(width, height, mock = false) {
  const server = await createServer({
    mode: "demo",
    ...(mock && {
      define: { "import.meta.env.VITE_GOOGLE_MAPS_KEY": JSON.stringify("test") },
      resolve: { alias: {
        "@googlemaps/js-api-loader": fileURLToPath(new URL("./maps.mock.mjs", import.meta.url)),
      } },
    }),
    cacheDir: "node_modules/.vite-group-" + servers.length,
    server: { port: 0, strictPort: false, hmr: false },
  });
  servers.push(server);
  await server.listen();
  const url = server.resolvedUrls.local[0];
  const page = await browser.newPage({ viewport: { width, height } });
  page.setDefaultTimeout(15000);
  page.on("pageerror", e => errors.push(e.message));
  // STUN uses UDP outside page.route. Check the configuration, then
  // pass only local candidates to the real WebRTC connection.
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
    if (route.request().url() === url + "api/quota") {
      page.reserved = (page.reserved || 0) + 1;
      return route.fulfill({ status: page.full ? 429 : 200, json: { allowed: true, remaining: 5, limit: 6 } });
    }
    if (route.request().url().startsWith(url)) return route.continue();
    errors.push("Unexpected network request");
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
  await host.waitForSelector("#g-invite");
}

try {
  const host = await player(1366, 768);
  const guest = await player(390, 844);
  const third = await player(1366, 768);
  await host.fill("#g-name", "Host");
  await guest.fill("#g-name", "Gast");
  await third.click("#g-advanced summary");
  await third.fill("#g-stun", "");
  await guest.click("#g-join");
  await guest.fill("#g-input", "ongeldig");
  await guest.click("#g-connect");
  await guest.waitForSelector("#g-join");
  assert.match(await guest.innerText("#g-connect-status"), /Controleer/);
  await host.click("#g-invite");
  await host.waitForSelector("#g-code");
  const invitation = JSON.parse(await host.inputValue("#g-code"));
  for (const change of [{ protocol: "somewhere-group-v2" }, { catalogueVersion: "stale" }]) {
    await guest.click("#g-join");
    await guest.fill("#g-input", JSON.stringify({ ...invitation, ...change }));
    await guest.click("#g-connect");
    await guest.waitForSelector("#g-join");
    assert.match(await guest.innerText("#g-connect-status"), /Andere spelversie/);
  }
  await host.click("#g-cancel");
  await pair(host, guest);
  await pair(host, third);
  for (const page of [host, guest]) {
    assert.deepEqual(await page.evaluate(() => window.serversUsed.at(-1)),
      [{ urls: "stun:stun.cloudflare.com:3478" }]);
  }
  assert.deepEqual(await third.evaluate(() => window.serversUsed), [[]]);
  await guest.click("#g-chat summary");
  await guest.fill("#g-chat input", "<b>Samen?</b>");
  await guest.click("#g-chat button");
  await host.click("#g-chat summary");
  await host.locator("#g-chat [role=log]").getByText("<b>Samen?</b>", {exact:false}).first().waitFor();
  assert.equal(await host.locator("#g-chat b").count(), 0);
  assert.match(await host.innerText("#g-chat [role=log]"), /Gast/);
  // A host returning a different pin must not change the guest's atlas.
  const guestId = Number((await guest.locator("#g-players span").filter({ hasText: "(jij)" }).innerText()).split(" ")[0]);
  await host.evaluate(guestId => {
    const send = RTCDataChannel.prototype.send;
    RTCDataChannel.prototype.send = function(data) {
      const envelope = JSON.parse(data);
      if (envelope.packet.kind === "results") {
        const mine = envelope.packet.results.find(([id]) => id === guestId)[1];
        window.originalGuestPin = mine.pin;
        mine.pin = { lat: 1, lng: 1 };
        RTCDataChannel.prototype.send = send;
        return send.call(this, JSON.stringify(envelope));
      }
      return send.call(this, data);
    };
  }, guestId);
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
  const guestPin = await host.evaluate(() => window.originalGuestPin);
  assert.ok(guestPin);
  assert.deepEqual(await guest.evaluate(() => {
    const key = Object.keys(localStorage).find(key => key.startsWith("somewhere.atlas.v1."));
    return JSON.parse(localStorage.getItem(key)).guess;
  }), guestPin);
  await host.click("#g-again");
  assert.ok(await host.isHidden("#g-play"));
  assert.ok(await host.isVisible("#g-missing"));
  await host.click("#g-practice");
  for (const page of [host, guest]) {
    await page.click("#g-map svg");
    await page.click("#g-guess");
  }
  assert.equal(await host.innerText("#g-result"), "");
  await third.click("#g-leave");
  for (const page of [host, guest]) {
    await page.waitForSelector("#g-result li");
    assert.equal(await page.locator("#g-result li").count(), 2);
    assert.equal(await page.evaluate(() => localStorage.length), 2);
  }
  await host.click("#g-again");
  await host.selectOption("#g-style", "coop");
  await host.click("#g-practice");
  await host.click("#g-map svg");
  await host.click("#g-guess");
  await guest.click("#g-confirm");
  await guest.click("#g-map svg");
  await guest.click("#g-guess");
  await host.waitForFunction(() => document.querySelectorAll("#g-proposals button").length === 2);
  await host.click("#g-confirm");
  await guest.click("#g-confirm");
  for (const page of [host, guest]) {
    await page.waitForSelector("#g-result li");
    assert.match(await page.innerText("#g-result"), /Samen.*km/);
  }
  await host.click("#g-again");
  await host.selectOption("#g-style", "bullseye");
  await host.click("#g-practice");
  await guest.click("#g-map svg");
  await guest.click("#g-probe");
  await host.waitForSelector("#g-circles div");
  assert.match(await host.innerText("#g-circles"), /Buiten de cirkel/);
  await guest.waitForSelector("#g-circles div");
  assert.ok(await guest.isHidden("#g-probe"));
  const box = await host.locator("#g-map svg").boundingBox();
  await host.click("#g-map svg", { position: { x: box.width * 0.514, y: box.height * 0.205 } });
  await host.click("#g-probe");
  await guest.waitForSelector("#g-circles div:nth-child(2)");
  assert.match(await guest.innerText("#g-circles"), /Binnen de cirkel/);
  assert.equal(await guest.locator("#g-map path").count(), 3);
  await host.click("#g-guess");
  await host.click("#g-confirm");
  await guest.click("#g-confirm");
  await guest.waitForSelector("#g-result li");
  await host.click("#g-again");
  await host.selectOption("#g-style", "versus");
  await host.click("#g-practice");
  for (const page of [host, guest]) {
    await page.click("#g-map svg");
    assert.ok(await page.isHidden("#g-bullseye"));
    await page.click("#g-guess");
  }
  await guest.waitForSelector("#g-result li");
  assert.match(await guest.innerText("#g-status"), /Eindstand/);
  assert.match(await guest.innerText("#g-result li:first-child"), /km/);
  assert.match(await host.innerText("#g-chat [role=log]"), /Samen/);

  await host.fill("#g-chat input", "Unsent");
  await guest.click("#g-leave");
  await host.waitForSelector("#g-chat", { state: "hidden" });
  assert.equal(await host.textContent("#g-chat [role=log]"), "");
  assert.equal(await host.inputValue("#g-chat input"), "");
  assert.equal(await host.textContent("#g-chat .chat-unread"), "");

  const first = await player(1366, 768, true);
  const second = await player(390, 844, true);
  await pair(first, second);
  await first.waitForSelector("#g-difficulty");
  await first.selectOption("#g-difficulty select", "hard");
  const history = page => page.evaluate(() => JSON.parse(localStorage.getItem("somewhere.world.recent.v1") ?? "[]"));
  await first.selectOption("#g-style", "bullseye");
  second.full = true;
  await first.click("#g-play");
  await second.click("#g-accept");
  await first.waitForSelector("#g-start");
  assert.equal(await first.evaluate(() => window.calls.viewers), 0);
  assert.equal(await second.evaluate(() => window.calls.panoramas), 0);
  assert.deepEqual(await history(first), []);
  second.full = false;
  await first.evaluate(() => { window.failSearches = 1; });
  await first.click("#g-play");
  await second.click("#g-accept");
  for (const page of [first, second]) {
    await page.waitForSelector("#g-street > div");
    assert.equal(page.reserved, 2);
  }
  assert.equal(await second.evaluate(() => window.calls.requestedPano), "test");
  const ids = await history(first);
  assert.equal(ids.length, 1);
  assert.deepEqual(await history(second), ids);
  assert.equal(await first.evaluate(async id => (await import("/src/game/locations.ts")).worldAreas[id].kind, ids[0]), "road");
  await second.evaluate(() => window.mockStreet.setPov({heading:75,pitch:1}));
  await first.click("#g-players button");
  await first.waitForFunction(() => window.mockStreet.getPov().heading === 75);
  await second.getByText(/Kijkt met je mee/).waitFor();
  await first.click("#g-players button");
  await second.getByText(/Kijkt met je mee/).waitFor({ state: "detached" });
  await second.click("#g-hints button");
  assert.match(await second.innerText("#g-hints span"), /wegmarkeringen/);
  assert.equal(await first.innerText("#g-hints span"), "");
  await second.click("#g-google");
  await second.click("#g-probe");
  await first.waitForSelector("#g-circles div");
  assert.equal(await first.evaluate(() => window.calls.radius), 1500000);
  await second.selectOption("#language", "en");
  assert.match(await second.innerText("#g-hints span"), /road markings/);
  assert.match(await second.innerText("#g-status"), /Round/);
  assert.equal(await second.inputValue("#language"), "en");
  assert.equal(await first.inputValue("#language"), "nl");
  await second.click("#g-guess");
  await first.click("#g-confirm");
  await second.click("#g-confirm");
  await first.waitForSelector("#g-result li");
  assert.match(await first.innerText("#g-result"), /Totaal/);
  await second.waitForSelector("#g-result li");
  assert.match(await second.innerText("#g-result"), /Your score.*1 hint/);
  await second.selectOption("#language", "fr");
  assert.match(await second.innerText("#g-result"), /Ton score.*1 indice/);
  assert.equal(second.reserved, 2);
  for (const page of [first, second]) await page.evaluate(() => { window.testActual = { lat: 53, lng: 5 }; });
  await first.click("#g-next");
  await second.click("#g-accept");
  await second.waitForSelector("#g-google");
  assert.equal(await second.innerText("#g-hints span"), "");
  assert.equal(await second.innerText("#g-circles"), "");
  assert.ok(await second.isDisabled("#g-probe"));
  assert.ok(await second.isDisabled("#g-guess"));
  assert.equal(await second.evaluate(() => window.calls.maps), 1);
  await second.evaluate(() => window.gm_authFailure());
  await first.waitForSelector("#g-start");
  for (const page of [first, second]) {
    await page.waitForSelector("#g-round", { state: "hidden" });
    assert.equal(await page.locator("#g-street > div").count(), 0);
  }
  assert.deepEqual(errors, []);
  console.log("Group play and simulated Street View via WebRTC OK");
} finally {
  await browser.close();
  for (const server of servers) await server.close();
}
