import { fileURLToPath } from "node:url";
import { launch } from "./browser.mjs";
import { createServer } from "vite";
import assert from "node:assert/strict";

const browser = await launch();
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
  for (const change of [{ protocol: "somewhere-group-v3" }, { catalogueVersion: "stale" }]) {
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
  await guest.fill("#g-chat input:not([type=checkbox])", "<b>Samen?</b>");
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

  // A guest who reloads during a round returns to the same seat through a fresh invitation.
  await host.click("#g-again");
  await host.selectOption("#g-style", "coop");
  await host.click("#g-practice");
  await guest.waitForSelector("#g-map svg");
  await host.click("#g-map svg");
  await host.click("#g-guess");
  const credentials = () => guest.evaluate(() => JSON.parse(sessionStorage.getItem("somewhere.group.rejoin.v1")));
  const before = await credentials();
  assert.equal(before.id, guestId);
  await guest.reload();
  await guest.waitForSelector("#g-invite");
  assert.ok(await guest.isVisible("#g-rejoin"));
  await host.getByText(/afwezig/).waitFor();
  await host.click("#g-invite");
  await host.waitForSelector("#g-code");
  await guest.click("#g-join");
  await guest.fill("#g-input", await host.inputValue("#g-code"));
  await guest.click("#g-connect");
  await guest.waitForSelector("#g-code");
  await host.fill("#g-input", await guest.inputValue("#g-code"));
  await host.click("#g-connect");
  await guest.waitForSelector("#g-proposals button");
  await host.getByText(/afwezig/).waitFor({ state: "detached" });
  const after = await credentials();
  assert.equal(after.id, guestId);
  assert.notEqual(after.token, before.token);
  assert.equal(await host.locator("#g-players > span").count(), 2);
  assert.match(await guest.innerText("#g-players"), new RegExp(guestId + " · Gast \\(jij\\)"));
  assert.ok(await guest.isHidden("#g-guess"));
  assert.ok(await guest.isDisabled("#g-proposals button"));
  assert.match(await guest.innerText("#g-status"), /Je kijkt toe/);
  await host.click("#g-confirm");
  for (const page of [host, guest]) {
    await page.waitForSelector("#g-result li");
    assert.match(await page.innerText("#g-result"), /Samen.*km/);
  }
  // Returning after the final reveal shows the scores so far.
  await guest.reload();
  await guest.waitForSelector("#g-invite");
  await host.getByText(/afwezig/).waitFor();
  await host.click("#g-invite");
  await host.waitForSelector("#g-code");
  await guest.click("#g-join");
  await guest.fill("#g-input", await host.inputValue("#g-code"));
  await guest.click("#g-connect");
  await guest.waitForSelector("#g-code");
  await host.fill("#g-input", await guest.inputValue("#g-code"));
  await host.click("#g-connect");
  await guest.waitForSelector("#g-standings li");
  assert.match(await guest.innerText("#g-standings"), /Stand[\s\S]*Samen · Totaal .+ km/);

  // Spectators watch without guessing or saving a result.
  await host.click("#g-again");
  await host.selectOption("#g-style", "versus");
  await host.click("#g-players .g-role");
  await guest.getByText(/toeschouwer/).waitFor();
  const saved = await guest.evaluate(() => localStorage.length);
  await host.click("#g-practice");
  await guest.waitForSelector("#g-map svg");
  assert.ok(await guest.isHidden("#g-guess"));
  await host.click("#g-map svg");
  await host.click("#g-guess");
  await guest.waitForSelector("#g-result li");
  assert.equal(await guest.locator("#g-result li").count(), 1);
  assert.equal(await guest.evaluate(() => localStorage.length), saved);

  // Teams keep their suggestions and team chat private.
  await host.click("#g-again");
  await host.click("#g-players .g-role");
  await guest.getByText(/toeschouwer/).waitFor({ state: "detached" });
  await host.selectOption("#g-style", "teams");
  assert.match(await host.innerText("#g-players"), /Team 1[\s\S]*Team 2/);
  await host.click("#g-practice");
  await guest.waitForSelector("#g-map svg");
  await guest.click("#g-chat summary");
  await guest.check("#g-chat .chat-team input");
  await guest.fill("#g-chat input:not([type=checkbox])", "Alleen voor B");
  await guest.click("#g-chat button");
  await guest.locator("#g-chat [role=log]").getByText("Alleen voor B").waitFor();
  await host.click("#g-map svg");
  await host.click("#g-guess");
  await host.click("#g-confirm");
  await guest.waitForFunction(() => /1 van 2 teams akkoord/.test(document.querySelector("#g-status").textContent));
  assert.equal(await guest.locator("#g-proposals button").count(), 0);
  await guest.click("#g-map svg", { position: { x: 150, y: 40 } });
  await guest.click("#g-guess");
  await guest.click("#g-confirm");
  for (const page of [host, guest]) {
    await page.waitForSelector("#g-result li");
    assert.deepEqual(await page.locator("#g-map svg text").allTextContents().then(labels => labels.filter(Boolean)), ["T1", "T2", "!"]);
    assert.match(await page.innerText("#g-result"), /Team 1.*km[\s\S]*Team 2.*km/);
  }
  assert.doesNotMatch(await host.innerText("#g-chat [role=log]"), /Alleen voor B/);
  assert.match(await guest.innerText("#g-result li:nth-child(2)"), /\(jij\)/);

  // The guide sees the answer and does not play.
  await host.click("#g-again");
  await host.selectOption("#g-style", "versus");
  await host.check("#g-guide");
  const hostSaved = await host.evaluate(() => localStorage.length);
  await host.click("#g-practice");
  await host.waitForSelector("#g-map svg");
  assert.ok(await host.isHidden("#g-guess"));
  assert.match(await host.innerText("#g-status"), /Jij bent de gids/);
  assert.equal(await host.locator("#g-map text", { hasText: "!" }).count(), 1);
  assert.equal(await guest.locator("#g-map text", { hasText: "!" }).count(), 0);
  await guest.click("#g-map svg");
  await guest.click("#g-guess");
  await host.waitForSelector("#g-result li");
  assert.equal(await host.locator("#g-result li").count(), 1);
  assert.equal(await host.evaluate(() => localStorage.length), hostSaved);
  await host.click("#g-again");
  await host.uncheck("#g-guide");

  await host.fill("#g-chat input:not([type=checkbox])", "Unsent");
  await guest.click("#g-leave");
  await host.waitForSelector("#g-chat", { state: "hidden" });
  assert.equal(await host.textContent("#g-chat [role=log]"), "");
  assert.equal(await host.inputValue("#g-chat input:not([type=checkbox])"), "");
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
  const latest = page => page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith("somewhere.atlas.v1."))
    .map(key => JSON.parse(localStorage.getItem(key))).sort((a, b) => b.played.localeCompare(a.played))[0]);
  for (const page of [first, second]) {
    const { game, pano, near, actual } = await latest(page);
    const { id, ...rest } = game;
    assert.match(id, /^[0-9a-f]{12}-\d+-\d+$/);
    assert.deepEqual(rest, { kind: "group", rounds: 3, level: "hard", style: "bullseye", round: 1 });
    // The scoreboard links to the scene by its ID. The coordinates of the scene are not kept.
    assert.deepEqual([pano, actual], ["test", undefined]);
    assert.ok(Number.isFinite(near.lat) && near.lat !== 52);
  }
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
  // Exploration relay: one player moves at a time and the others follow.
  const inert = page => page.evaluate(() => document.querySelector("#g-street").inert);
  const later = page => page.evaluate(() => { const now = Date.now; Date.now = () => now() + 21000; });
  // Each search returns its own point so the host finds a fresh start.
  await first.evaluate(() => { window.useSearch = true; });
  await first.selectOption("#g-style", "coop");
  await first.selectOption("#g-relay", "20");
  await first.click("#g-play");
  await second.click("#g-accept");
  for (const page of [first, second]) await page.waitForSelector("#g-relay-status:not([hidden])");
  assert.ok(await first.isVisible("#g-round .countdown button"));
  assert.ok(await second.isVisible("#g-round .countdown"));
  assert.ok(await second.isHidden("#g-round .countdown button"));
  assert.equal(await inert(first), false);
  assert.equal(await inert(second), true);
  assert.equal(await second.locator("#g-players button").count(), 0);
  await first.evaluate(() => window.mockStreet.setPov({ heading: 120, pitch: 2 }));
  await second.waitForFunction(() => window.mockStreet.getPov().heading === 120);
  await later(first);
  await second.waitForFunction(() => !document.querySelector("#g-street").inert);
  assert.equal(await inert(first), true);
  await second.evaluate(() => window.mockStreet.setPov({ heading: 200, pitch: 0 }));
  await first.waitForFunction(() => window.mockStreet.getPov().heading === 200);
  await later(first);
  await second.waitForFunction(() => document.querySelector("#g-street").inert);
  assert.ok(await first.isHidden("#g-round .countdown"));
  assert.match(await first.innerText("#g-relay-status"), /verkenning is voorbij/);
  assert(await second.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await second.click("#g-google");
  await second.click("#g-guess");
  await first.click("#g-confirm");
  await second.click("#g-confirm");
  await second.waitForSelector("#g-result li");

  // The guide chooses the World area, sees the answer and does not play.
  await first.click("#g-again");
  await first.selectOption("#g-relay", "0");
  await first.selectOption("#g-style", "versus");
  await first.check("#g-guide");
  await first.selectOption("#g-country", "JP");
  const chosen = await first.evaluate(async () => {
    const { worldAreas } = await import("/src/game/locations.ts");
    const select = document.querySelector("#g-area");
    select.value = [...select.options].find(option => worldAreas[option.value].kind === "city").value;
    return worldAreas[select.value];
  });
  const atlas = await first.evaluate(() => localStorage.length);
  await first.evaluate(() => { window.calls.labels = []; window.calls.searches = []; });
  await first.click("#g-play");
  await second.click("#g-accept");
  await second.waitForSelector("#g-street > div");
  await first.waitForSelector("#g-street > div");
  const search = await first.evaluate(() => window.calls.searches[0].location);
  assert.ok(Math.abs(search.lat - chosen.lat) < 0.1 && Math.abs(search.lng - chosen.lng) < 0.1);
  assert.ok(await first.isHidden("#g-guess"));
  assert.ok(await first.evaluate(() => window.calls.labels.includes("!")));
  await second.click("#g-google");
  await second.click("#g-guess");
  for (const page of [first, second]) await page.waitForSelector("#g-result li");
  assert.equal(await first.locator("#g-result li").count(), 1);
  assert.match(await first.innerText("#g-status"), new RegExp(chosen.title));
  assert.equal(await first.evaluate(() => localStorage.length), atlas);
  const guided = (await latest(second)).game;
  assert.deepEqual([guided.style, guided.level, guided.round], ["versus", undefined, 1]);
  // Between rounds the guide switches to a random place, which does have a level.
  await first.selectOption("#g-country", "");
  await first.click("#g-next");
  await second.click("#g-accept");
  await second.waitForSelector("#g-street > div");
  await second.click("#g-google");
  await second.click("#g-guess");
  await second.waitForSelector("#g-result li");
  const random = (await latest(second)).game;
  assert.deepEqual([random.id, random.level, random.round], [guided.id, "hard", 2]);

  // A guest who reloads and returns between rounds continues the same scoreboard entry.
  await first.click("#g-again");
  await first.uncheck("#g-guide");
  await first.click("#g-play");
  await second.click("#g-accept");
  const guessAll = async () => {
    for (const page of [first, second]) {
      await page.waitForSelector("#g-street > div");
      await page.click("#g-google");
      await page.click("#g-guess");
    }
    for (const page of [first, second]) await page.waitForSelector("#g-result li");
  };
  await guessAll();
  await second.reload();
  await second.waitForSelector("#g-invite");
  await first.getByText(/afwezig/).waitFor();
  await first.click("#g-invite");
  await first.waitForSelector("#g-code");
  await second.click("#g-join");
  await second.fill("#g-input", await first.inputValue("#g-code"));
  await second.click("#g-connect");
  await second.waitForSelector("#g-code");
  await first.fill("#g-input", await second.inputValue("#g-code"));
  await first.click("#g-connect");
  await second.waitForSelector("#g-standings li");
  await first.click("#g-next");
  await second.click("#g-accept");
  await guessAll();
  for (const [page, count] of [[first, 3], [second, 4]]) {
    const games = await page.evaluate(async () => {
      const { readRounds } = await import("/src/atlas.ts");
      const { groupGames } = await import("/src/scores/games.ts");
      return groupGames(readRounds().entries).map(game => [game.info.style, game.rounds.map(round => round.game.round)]);
    });
    assert.equal(games.length, count);
    // The second player also played both guided rounds.
    assert.deepEqual(games.filter(([, rounds]) => rounds.length > 1), Array(count - 2).fill(["versus", [1, 2]]));
  }
  assert.deepEqual(errors, []);
  console.log("Group play and simulated Street View via WebRTC OK");
} finally {
  await browser.close();
  for (const server of servers) await server.close();
}
