import { dailyRound } from "./daily.smoke.mjs";
import { launch } from "./browser.mjs";
import { createServer } from "vite";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

async function serve(mock = false) {
  const server = await createServer({
    mode: "demo",
    cacheDir: mock ? "node_modules/.vite-smoke-maps" : "node_modules/.vite-smoke-demo",
    server: { port: 0, strictPort: false, hmr: false },
    ...(mock && {
      define: { "import.meta.env.VITE_GOOGLE_MAPS_KEY": JSON.stringify("test") },
      resolve: {
        alias: {
          "@googlemaps/js-api-loader": fileURLToPath(new URL("./maps.mock.mjs", import.meta.url)),
        },
      },
    }),
  });
  await server.listen();
  return server;
}

const browser = await launch();
const errors = [];
async function newPage(server, viewport, quota, context) {
  const page = context ? await context.newPage() : await browser.newPage({ viewport });
  page.setDefaultTimeout(5000);
  page.on("pageerror", (e) => errors.push(e.message));
  const url = server.resolvedUrls.local[0];
  await page.route("**/*", (route) => {
    const target = route.request().url();
    if (target.startsWith(url)) {
      if (target === url + "api/quota") {
        if (quota) return quota(route);
      } else return route.continue();
    }
    errors.push("Unexpected network request");
    return route.abort();
  });
  await page.goto(url);
  return page;
}

// Walk through the map window. The last key makes the choice and closes it.
async function chooseMap(page, ...keys) {
  await page.click("#region");
  for (const key of keys) await page.click('.map-choice .pick[data-key="' + key + '"]');
  await page.waitForSelector(".map-choice[open]", { state: "detached" });
}
// Once a list exists, the editor sits one step further, next to the saved lists.
async function editAreas(page) {
  await page.click("#region");
  await page.click('.map-choice .pick[data-key="Mijn gebieden"]');
  if (await page.locator(".map-choice[open]").count()) await page.click('.map-choice .pick[data-key="Mijn gebieden"]');
  await page.waitForSelector("#areas .saved", { state: "attached" });
}

async function manageLists(server) {
  const page = await newPage(server, { width: 360, height: 800 });
  const files = new Set();
  page.on("request", request => {
    const path = new URL(request.url()).pathname;
    if (request.resourceType() === "fetch" && path.endsWith(".bin")) files.add(path);
  });
  await page.click('a[href="#gebieden"]');
  await page.fill(".search", "Toscane");
  await page.click('[data-key="R:IT:Toscana"]');
  await page.fill(".list-name", "Reis");
  await page.click(".save");
  await page.waitForSelector("#areas:not([inert])");
  await page.reload();
  await page.click('.saved button:has-text("Reis")');
  await page.fill(".list-name", "Italië");
  await page.click(".save");
  await page.waitForSelector("#areas:not([inert])");
  await page.click(".clear");
  assert.equal(await page.inputValue(".list-name"), "");
  await page.click('.saved button:has-text("Italië")');
  assert.equal(await page.locator(".chosen button").count(), 1);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  page.once("dialog", dialog => dialog.accept());
  await page.click(".remove");
  await page.waitForSelector("#areas:not([inert])");
  assert.equal(await page.locator(".saved button").count(), 0);
  assert.deepEqual([...files], ["/data/area-index.bin"]);
  await page.close();
  console.log("Standalone area management without a Google key OK");
}

async function streak(server) {
  let reservations = 0;
  const page = await newPage(server, { width: 390, height: 844 }, route => {
    reservations++;
    return route.fulfill({ json: { allowed: true, remaining: 5, limit: 6 } });
  });
  await page.click('a[href="#reeks"]');
  await page.waitForSelector("#play");
  await page.evaluate(() => { window.useSearch = true; Math.random = () => 0; });
  const country = () => page.evaluate(async () => {
    const { worldAreas } = await import("/src/game/locations.ts");
    return worldAreas[JSON.parse(localStorage.getItem("somewhere.world.recent.v1")).at(-1)].country;
  });
  assert.ok(await page.isHidden("#setup"));
  await page.selectOption("#difficulty select", "easy");
  await page.click("#play");
  await page.waitForSelector("#country");
  assert.ok(await page.isDisabled("#guess"));
  assert.ok(await page.isVisible("#street"));
  assert.ok(await page.isVisible("#panel #map"));
  await page.click("#expand-map");
  assert.ok(await page.isVisible("#panel.expanded #country"));
  await page.keyboard.press("Escape");
  const correct = await country();
  const mapClick = async point => {
    await page.evaluate(value => { window.testMapClick = value; }, point);
    await page.click("#map");
  };
  await mapClick({ lat: 52.37, lng: 4.9 });
  assert.equal(await page.inputValue("#country"), "NL");
  await mapClick({ lat: 0, lng: -30 });
  assert.equal(await page.inputValue("#country"), "");
  assert.ok(await page.isDisabled("#guess"));
  await mapClick(await page.evaluate(() => window.calls.searches.at(-1).location));
  assert.equal(await page.inputValue("#country"), correct);
  assert.equal(reservations, 1);
  await page.selectOption("#language", "en");
  assert.equal(await page.inputValue("#country"), correct);
  await page.click("#guess");
  assert.match(await page.innerText("#status"), /Streak\s+1\s+Best\s+1/);
  await page.click("#guess");
  await page.waitForSelector("#country");
  await page.evaluate(() => window.gm_authFailure());
  await page.waitForSelector("#country", { state: "hidden" });
  assert.match(await page.innerText("#error"), /billing/);
  assert.match(await page.innerText("#start .score"), /Streak\s+1\s+Best\s+1/);
  // The settings can change here. The streak stays one game on the scoreboard.
  await page.selectOption("#difficulty select", "hard");
  await page.click("#play");
  await page.waitForSelector("#country");
  await page.selectOption("#country", await country() === "NL" ? "FR" : "NL");
  await page.click("#guess");
  assert.match(await page.innerText("#answer"), /Streak over/);
  assert.equal(reservations, 3);
  await page.click("#guess");
  await page.waitForSelector("#play");
  assert.match(await page.innerText("#start .score"), /^Best\s+1$/);
  await page.click("#play");
  await page.waitForSelector("#country");
  await page.selectOption("#country", await country());
  await page.click("#guess");
  assert.match(await page.innerText("#status"), /Streak\s+1\s+Best\s+1/);
  assert.equal(reservations, 4);
  await page.reload();
  await page.waitForSelector("#start .score");
  assert.match(await page.innerText("#start .score"), /^Best\s+1$/);
  await page.selectOption("#language", "nl");
  await page.click("#back");
  await page.click('a[href="#scores"]');
  const games = page.locator(".score-games summary");
  await games.first().waitFor();
  assert.equal(await games.count(), 2);
  assert.match(await games.last().innerText(), /Makkelijk · stad → Moeilijk · buitengebied/);
  await page.close();
  console.log("Country streak, language changes and local best OK");
}

async function loenen(server) {
  const page = await newPage(server, { width: 1366, height: 768 }, route =>
    route.fulfill({ json: { allowed: true, remaining: 5, limit: 6 } }));
  await page.click('a[href="#waar"]');
  await page.click("#back");
  await page.click('a[href="#waar"]');
  await editAreas(page);
  await page.fill(".search", "Loenen");
  await page.click('.matches [data-key="BAG:2251"]');
  assert.match(await page.innerText(".coverage"), /3 startgebieden.*andere plek/);
  await page.evaluate(async () => {
    Math.random = (await import("/src/game/game.ts")).dailyRandom(new Date("2026-03-01"));
  });
  await page.click("#play");
  for (let i = 1; i <= 5; i++) {
    await page.waitForFunction(n => window.calls.fits === 2 * n - 1, i);
    await page.click("#map");
    await page.click("#guess");
    await page.click("#guess");
  }
  await page.waitForSelector("#menu");
  const starts = await page.evaluate(() => JSON.parse(localStorage.getItem("somewhere.starts.v1")));
  assert.equal(starts.length, 5);
  assert.ok(starts.every(start => start.pano && Object.keys(start).length === 3));
  await page.close();
  console.log("Menu shortcut and five rounds in Loenen OK");
}

async function walking(server) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await newPage(server, undefined, route =>
    route.fulfill({ json: { allowed: true, remaining: 5, limit: 6 } }), context);
  await page.click('a[href="#waar"]');
  await page.selectOption("#rounds", "1");
  await page.click("#play");
  await page.waitForSelector("#game");
  await page.evaluate(() => {
    const s = window.mockStreet;
    s.setPov({ heading: 120, pitch: 10 });
    s.setZoom(2);
    s.setPano("away");
    s.setPano("away");
    s.setPano("test");
    s.setPano("farther");
  });
  assert.match(await page.innerText("#hints small"), /3 stappen/);
  assert.ok(await page.isVisible("#shortcuts span:nth-child(3)"));
  await page.click(".return-start");
  assert.ok(await page.isHidden("#shortcuts span:nth-child(3)"));
  assert.deepEqual(await page.evaluate(() => [window.mockStreet.getPano(), window.mockStreet.getZoom(),
    window.mockStreet.getPov(), window.calls.panoramas]), ["test", 1, { heading: 0, pitch: 0 }, 1]);
  // Jump ahead floats over the panorama, uncovered, and jumps the way the player looks.
  const jumpButton = page.locator("#street .jump button");
  // The map panel leaves room for the button on a phone held sideways.
  const size = page.viewportSize();
  for (const width of [667, 740, 844]) {
    await page.setViewportSize({ width, height: 360 });
    const [jump, panel] = [await jumpButton.boundingBox(), await page.locator("#panel").boundingBox()];
    assert.ok(jump.x >= panel.x + panel.width && jump.x + jump.width <= width, JSON.stringify({ width, jump, panel }));
  }
  await page.setViewportSize(size);
  assert.match(await jumpButton.innerText(), /500 m · −10/);
  assert.ok(await jumpButton.evaluate(button => {
    const box = button.getBoundingClientRect();
    return document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)?.closest("button") === button;
  }), "Nothing covers the jump button");
  await page.evaluate(() => { window.failSearches = 1; });
  await jumpButton.click();
  await page.waitForSelector(".jump:not([aria-busy])");
  assert.ok(await page.locator(".jump button:focus").count());
  assert.match(await page.innerText(".jump p"), /Geen straatbeeld/);
  assert.doesNotMatch(await page.innerText("#hints small"), /Sprongen/);
  await page.evaluate(() => { mockStreet.setPov({ heading: 90, pitch: 0 }); });
  await jumpButton.click();
  await page.waitForFunction(() => document.querySelector(".jump p").textContent === "");
  assert.ok(await page.locator(".jump button:focus").count());
  assert.ok(await page.evaluate(() => calls.search.lng > 4 && Math.abs(calls.search.lat - 52) < 0.0001));
  assert.match(await page.innerText("#hints small"), /3 stappen · −3 punten · Sprongen · −10 punten/);
  await page.click(".return-start");
  await page.evaluate(() => { window.delayJump = true; });
  await jumpButton.click();
  await page.evaluate(() => { mockStreet.setPano("manual"); completeJump(); });
  assert.equal(await page.evaluate(() => mockStreet.getPano()), "manual");
  await page.evaluate(() => { window.delayJump = true; });
  await jumpButton.click();
  await page.click("#map");
  await page.click("#guess");
  await page.evaluate(() => completeJump());
  assert.equal(await page.evaluate(() => mockStreet.getPano()), "manual");
  assert.match(await page.innerText("#answer"), /4 stappen · −4 punten · Sprongen · −10 punten/);
  await page.click(".format-results summary");
  assert.match(await page.innerText(".format-results"), /Sprongen · −10 punten/);
  await page.reload();
  await page.selectOption("#movement", "still");
  await page.click("#play");
  // Three searches only find the previous start. The game then uses it again.
  await page.waitForSelector("#game:not([hidden])");
  assert.equal(await page.innerText("#error"), "");
  assert.deepEqual(await page.evaluate(() => [window.calls.panoramas, window.calls.viewers]), [3, 1]);
  await page.reload();
  await page.selectOption("#movement", "still");
  const other = await newPage(server, undefined, undefined, context);
  await other.evaluate(async () => (await import("/src/panorama.ts")).clearStartHistory());
  await other.close();
  await page.click("#play");
  await page.waitForSelector("#game");
  assert.equal(await page.locator(".jump").count(), 0);
  await page.evaluate(() => window.gm_authFailure());
  await page.waitForSelector("#error:not(:empty)");
  assert.match(await page.innerText("#error"), /facturering/);
  assert.ok(await page.isHidden("#game"));
  assert.equal(await page.evaluate(() => window.mockStreet.getVisible()), false);
  await context.close();
  console.log("Walking, free return and strict panorama separation after reload OK");
}

async function practice(server, width, height) {
  const page = await newPage(server, { width, height });
  const missing = await page.evaluate(async () => {
    const { prepareStreet } = await import("/src/panorama.ts");
    try {
      await prepareStreet("test");
    } catch (error) {
      return error.message;
    }
  });
  assert.match(missing, /geen lokale Street View-sleutel/);
  await page.click('a[href="#metagids"]');
  await page.selectOption(".meta-guide select", "UY");
  assert.match(await page.innerText(".learning-explain"), /Uruguay/);
  assert.equal(await page.locator(".learning-explain dt").first().evaluate(n => getComputedStyle(n).color), "rgb(21, 62, 61)");
  await page.selectOption("#language", "en");
  assert.equal(await page.innerText(".meta-guide h1"), "Meta guide");
  assert.equal(await page.inputValue(".meta-guide select"), "UY");
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.selectOption("#language", "nl");
  await page.click("#back");
  await page.click('a[href="#reeks"]');
  await page.waitForSelector("#error");
  assert.match(await page.innerText("#error"), /Street View-sleutel/);
  assert.ok(await page.isHidden("#play"));
  await page.click("#back");
  await page.click('a[href="#oefenen"]');
  await page.waitForSelector("#game:not([hidden])");
  // Simulate a foreground Street View layer over the practice scene.
  await page.addStyleTag({
    content: "#street::after { content: ''; position: absolute; inset: 0; z-index: 1000; }",
  });
  assert(await page.isDisabled("#guess"));
  await page.click("svg.atlas");
  assert.equal(await page.locator("#extras, #radius, #note, #area").count(), 0);
  await page.click("#guess");
  assert.match(await page.innerText("#answer"), /Texel.*km/);
  await page.waitForSelector(".format-results summary");
  assert.equal(await page.locator("#clue").count(), 0);
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await page.click("#guess");
  await page.waitForSelector("#menu");
  await page.click('a[href="#atlas"]');
  await page.waitForSelector(".travel-log");
  await page.getByText("Vuurtoren van Texel", { exact: false }).first().waitFor();
  console.log(width, "OK");
  await page.close();
}

async function checkStart(server, deniedRound, status) {
  let reservations = 0;
  const page = await newPage(server, { width: 1366, height: 768 }, (route) => {
    if (route.request().method() === "POST" && ++reservations === deniedRound)
      return route.fulfill({ status });
    return route.fulfill({ json: { allowed: true, remaining: 5 - reservations, limit: 5 } });
  });
  await page.click('a[href="#waar"]');
  await chooseMap(page, "Aan zee");
  await page.selectOption("#rounds", "3");
  await page.selectOption("#movement", "still");
  await page.click("#play");
  for (let i = 1; i < deniedRound; i++) {
    await page.waitForFunction((n) => window.calls.panoramas === n, i);
    assert.equal(reservations, i);
    assert.ok(await page.locator("#street").evaluate((node) => node.inert));
    await page.click("#map");
    await page.click("#guess");
    await page.click("#guess");
  }
  const error = deniedRound > 1 ? "#retry-error" : "#error";
  await page.waitForSelector(error + ":not(:empty)");
  assert.match(await page.innerText(error), status === 429 ? /daglimiet/ : /niet bereikbaar/);
  assert.equal(reservations, deniedRound);
  const calls = await page.evaluate(() => window.calls);
  assert.equal(calls.panoramas, deniedRound - 1);
  assert.equal(calls.libraries > 0, deniedRound > 1);
  if (deniedRound === 2) {
    assert.match(await page.innerText("#answer"), /km ernaast/);
    assert.match(await page.innerText("#guess"), /opnieuw proberen/);
    const lateFailure = status === 503;
    for (const n of [2, 3]) {
      await page.click("#guess");
      await page.waitForFunction(n => document.querySelector("#status").textContent === "Ronde " + n + " / 3", n);
      if (n === 2 && lateFailure) {
        await page.evaluate(() => window.gm_authFailure());
        await page.waitForSelector("#retry-error:not(:empty)");
        assert.match(await page.innerText("#retry-error"), /facturering/);
        await page.click("#guess");
        await page.waitForFunction(() => window.calls.viewers === 2);
      }
      assert.equal(await page.textContent(error), "");
      await page.click("#map");
      await page.click("#guess");
    }
    const distances = await page.evaluate(() => Object.keys(localStorage)
      .filter(key => key.startsWith("somewhere.atlas.v1.")).map(key => JSON.parse(localStorage.getItem(key)).km));
    assert.equal(distances.length, 3);
    const total = distances.reduce((a, b) => a + b).toLocaleString("nl-NL", { maximumFractionDigits: 1 });
    assert.ok((await page.innerText("#answer")).includes("Totaal " + total + " km"));
    assert.equal(reservations, lateFailure ? 5 : 4);
    assert.equal(await page.evaluate(() => window.calls.viewers), lateFailure ? 2 : 1);
  }
  await page.close();
  console.log("Reservation", deniedRound, status, "OK");
}

async function internationalRoads(server) {
  let reservations = 0;
  const page = await newPage(server, { width: 390, height: 844 }, route => {
    if (route.request().method() === "POST") reservations++;
    return route.fulfill({ json: { allowed: true, remaining: 5, limit: 6 } });
  });
  const packs = [];
  page.on("request", request => {
    if (request.resourceType() === "fetch" && request.url().includes("/data/roads/")) packs.push(new URL(request.url()).pathname);
  });
  await page.click('a[href="#waar"]');
  await editAreas(page);
  await page.fill(".search", "Bueng Kan");
  await page.click('.matches [data-key="NE:THA-5499"]');
  // Without cities or villages, Easy counts and plays the roads it does have.
  await page.selectOption("#difficulty select", "easy");
  assert.match(await page.innerText("#areas .coverage"), /^112 startgebieden/);
  assert.equal(reservations, 0);
  assert.deepEqual(packs, []);
  await page.click("#play");
  await page.waitForSelector("#game");
  assert.deepEqual(packs, ["/data/roads/TH.bin"]);
  assert.equal(reservations, 1);
  // The selection lies in one country, so no hint may repeat that.
  while (await page.isEnabled("#hints button")) {
    await page.click("#hints button");
    assert.doesNotMatch(await page.innerText("#hints span"), /halfrond|Azië|^Thailand$/);
  }
  await page.click("#map");
  await page.click("#guess");
  assert.match(await page.innerText("#answer"), /Bueng Kan.*Thailand/);
  await page.close();
  console.log("New road-only region, lazy country loading and hints within one country OK");
}

async function mixedSelection(server) {
  let reservations = 0;
  const page = await newPage(server, { width: 360, height: 800 }, route => {
    if (route.request().method() === "POST") reservations++;
    return route.fulfill({ json: { allowed: true, remaining: 5, limit: 6 } });
  });
  await page.click('a[href="#waar"]');
  await editAreas(page);
  await page.click("#play");
  await page.waitForSelector("#error:not(:empty)");
  assert.equal(reservations, 0);
  for (const [term, key] of [["Friesland", "P:Friesland"], ["Antwerpen", "NE:BEL-3480"],
    ["Toscane", "R:IT:Toscana"], ["Bretagne", "R:FR:Bretagne"], ["Hoogerheide", "BAG:1000"]]) {
    await page.fill("#areas .search", term);
    await page.click('#areas .matches [data-key="' + key + '"]');
  }
  await page.fill(".list-name", "Reis");
  await page.click("#areas .save");
  await page.waitForSelector("#areas:not([inert])");
  await page.reload();
  await editAreas(page);
  await page.click('.saved button:has-text("Reis")');
  assert.equal(await page.locator("#areas .chosen button").count(), 5);
  await page.selectOption("#language", "en");
  assert.match(await page.innerText(".chosen"), /Tuscany/);
  assert.match(await page.innerText(".chosen"), /Hoogerheide · Locality/);
  await page.selectOption("#rounds", "5");
  await page.click("#play");
  for (let i = 1; i <= 5; i++) {
    await page.waitForFunction(n => window.calls.fits === 2 * n - 1, i);
    await page.click("#map");
    await page.click("#guess");
    await page.click("#guess");
  }
  assert.equal(reservations, 5);
  await page.close();
  console.log("International search, saved lists and mixed rounds OK");
}

async function areaSelection(server) {
  let reservations = 0;
  const page = await newPage(server, { width: 360, height: 800 }, route => {
    if (route.request().method() === "POST") reservations++;
    return route.fulfill({ json: { allowed: true, remaining: 5, limit: 6 } });
  });
  await page.click('a[href="#waar"]');
  await editAreas(page);
  const add = async (term, key) => {
    await page.fill("#areas .search", term);
    await page.click('#areas .matches [data-key="' + key + '"]');
  };
  await add("utrecht", "P:Utrecht");
  const size = await page.innerText("#areas .coverage");
  await add("utrecht", "M:Utrecht");
  await add("lombok oost", "BU03440121");
  assert.equal(await page.innerText("#areas .coverage"), size);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.fill(".list-name", "Lek en stad");
  await page.click("#areas .save");
  await page.waitForSelector("#areas:not([inert])");
  await page.reload();
  await editAreas(page);
  assert.ok(await page.isHidden("#areas .coverage"));
  assert.equal(await page.innerText("#areas .saved small"), "Utrecht, Lombok-Oost");
  await page.click('.saved button:has-text("Lek en stad")');
  assert.ok(await page.isVisible("#areas .coverage"));
  assert.equal(await page.locator("#areas .chosen button").count(), 3);
  await page.selectOption("#language", "en");
  assert.equal(await page.innerText("#areas h2"), "Edit area");
  assert.equal(await page.inputValue(".list-name"), "Lek en stad");
  await page.selectOption("#language", "nl");
  await page.click('#areas .chosen [data-key="P:Utrecht"]');
  await page.click('#areas .chosen [data-key="M:Utrecht"]');
  await page.selectOption("#difficulty select", "hard");
  await page.click("#play");
  await page.waitForSelector("#error:not(:empty)");
  assert.equal(reservations, 0);
  await page.selectOption("#difficulty select", "easy");
  await page.selectOption("#rounds", "1");
  await page.click("#areas .save");
  await page.waitForSelector("#areas:not([inert])");
  await page.evaluate(() => { window.outside = 1; });
  await page.click("#play");
  await page.waitForSelector("#game");
  assert.equal(reservations, 1);
  assert.equal(await page.evaluate(() => window.calls.panoramas), 2);
  assert.equal(await page.evaluate(() => window.calls.fits), 1);
  await page.click("#map");
  await page.click("#guess");
  assert.match(await page.innerText("#answer"), /Lombok-Oost/);
  await page.click("#guess");
  await page.click('a[href="#waar"]');
  await editAreas(page);
  await page.click('.saved button:has-text("Lek en stad")');
  assert.equal(await page.locator("#areas .chosen button").count(), 1);
  page.once("dialog", dialog => dialog.accept());
  await page.click("#areas .remove");
  await page.waitForSelector("#areas:not([inert])");
  assert.equal(await page.locator("#areas .saved button").count(), 0);
  await page.close();
  console.log("Dutch area lists, levels and boundary retries OK");
}

async function regionalHistory(server) {
  let reservations = 0;
  const page = await newPage(server, { width: 390, height: 844 }, route => {
    if (route.request().method() === "POST") reservations++;
    return route.fulfill({ json: { allowed: true, remaining: 5, limit: 6 } });
  });
  async function start(movement, isolated = 0) {
    await page.click('a[href="#waar"]');
    await chooseMap(page, "K:Europe", "C:NL", "C:NL");
    await page.selectOption("#movement", movement);
    await page.evaluate(n => { Math.random = () => 0; window.isolated = n; }, isolated);
    await page.click("#play");
    await page.waitForSelector("#game");
    return page.evaluate(() => ({
      calls: window.calls, pano: window.mockStreet.getPano(),
      recent: JSON.parse(localStorage.getItem("somewhere.curated.recent.v1")),
    }));
  }
  const first = await start("still");
  assert.equal(first.recent.length, 1);
  assert.match(first.recent[0], /^BU/);
  await page.click("#back");
  const second = await start("walk");
  assert.notEqual(first.pano, second.pano);
  assert.notEqual(first.recent[0], second.recent[0]);
  assert.deepEqual(second.recent.slice(1), first.recent);
  assert.deepEqual(second.calls.movement, [true, true]);
  await page.click("#back");
  const third = await start("turn", 1);
  assert.equal(third.calls.searches.length, 2);
  assert.equal(new Set(third.recent).size, 3);
  assert.deepEqual(third.recent.slice(1), second.recent);
  for (const search of third.calls.searches) {
    assert.deepEqual(search.sources, ["google", "outdoor"]);
    assert.equal(search.preference, "nearest");
  }
  assert.equal(third.calls.viewers, 1);
  assert.equal(reservations, 3);
  await page.click("#map");
  await page.click("#guess");
  const expected = await page.evaluate(async code => (await (await import("/src/game/locations.ts")).loadNetherlands()).find(p => p.code === code).title, third.recent[0]);
  assert.ok((await page.innerText("#answer")).includes(expected));
  await page.close();
  console.log("Regional history and isolated panorama fallback OK");
}

async function playSeries(server) {
  let reservations = 0;
  const page = await newPage(server, { width: 390, height: 844 }, (route) => {
    if (route.request().method() === "POST") reservations++;
    return route.fulfill({ json: { allowed: true, remaining: 3 - reservations, limit: 3 } });
  });
  await page.click('a[href="#waar"]');
  await page.selectOption("#rounds", "3");
  await chooseMap(page, "K:Europe", "C:NL", "C:NL");
  await page.selectOption("#movement", "turn");
  await page.click("#play");
  for (let i = 1; i <= 3; i++) {
    await page.waitForFunction((n) => window.calls.panoramas === n, i);
    assert.equal(reservations, i);
    assert.deepEqual(await page.evaluate(() => window.calls.movement), [false, false]);
    assert.equal(await page.locator("body > header").evaluate(header => getComputedStyle(header).backgroundColor), "rgb(249, 241, 223)",
      "the page illustration stays hidden behind the header during a round");
    await page.click("#map");
    assert.equal(await page.innerText("#hints span"), "");
    await page.click("#hints button");
    assert.match(await page.innerText("#hints span"), /wegmarkeringen/);
    if (i === 1) assert.equal(await page.locator("#year").count(), 0);
    await page.click("#guess");
    const answer = await page.innerText("#answer");
    assert.doesNotMatch(answer, /2018-05/);
    if (i === 3) assert.match(answer, /Totaal/);
    await page.click("#guess");
  }
  await page.waitForSelector("#menu");
  await page.close();
  console.log("Three stationary rounds OK");
}

async function discovery(server) {
  let reservations = 0;
  const page = await newPage(server, { width: 390, height: 844 }, route => {
    if (route.request().method() === "POST") reservations++;
    return route.fulfill({ json: { allowed: true, remaining: 5, limit: 6 } });
  });
  await page.click('a[href="#waar"]');
  assert.ok(await page.isHidden("#shortcuts"));
  await page.selectOption("#format-mode", "temperature");
  // On a wide screen each explanation opens beside the form, level with its field.
  await page.setViewportSize({ width: 1366, height: 900 });
  for (const id of ["#region", "#movement", "#format-mode"]) {
    await page.focus(id);
    await page.hover(id);
    const [field, note, form] = await page.locator(id).evaluate(select =>
      [select.closest("label"), select.parentElement.querySelector(".choice-help"), document.querySelector("#settings")]
        .map(e => e.getBoundingClientRect().toJSON()));
    assert.ok(note.width > 0 && Math.abs(note.top - field.top) < 1 && note.left >= form.right, id + " explanation is beside its field");
  }
  await page.setViewportSize({ width: 390, height: 844 });
  assert.match(await page.innerText("#format-mode + small"), /4 pogingen/);
  assert.match(await page.innerText("#format-budget + small"), /500 km.*420 km/);
  await page.selectOption("#format-budget", "100");
  assert.match(await page.innerText("#format-budget + small"), /100 km.*20 km/);
  // The budget keeps its share of the chosen map, for a country at once and for a province after loading it.
  for (const [map, low, high] of [[["K:Europe", "C:NL", "C:NL"], 5, 9], [["K:Europe", "C:NL", "P:Friesland"], 2, 5], [["Wereld"], 100, 100]]) {
    await chooseMap(page, ...map);
    await page.waitForFunction(([low, high]) => {
      const km = parseFloat(document.querySelector("#format-budget").selectedOptions[0].textContent);
      const note = document.querySelector("#format-budget + small").textContent;
      return km >= low && km <= high && note.includes("van " + km + " km");
    }, [low, high]).catch(async error => { throw Error(map + ": " + await page.innerText("#format-budget + small"), { cause: error }); });
  }
  await page.selectOption("#format-budget", "0");
  await page.selectOption("#language", "en");
  assert.match(await page.innerText("#format-budget + small"), /total error/);
  await page.selectOption("#language", "nl");
  await page.selectOption("#format-mode", "classic");
  await chooseMap(page, "Wijnstreken");
  assert.match(await page.innerText("#region + small"), /rond dit thema/);
  await chooseMap(page, "Mijn lastigste landen");
  await page.selectOption("#rounds", "1");
  await page.click("#play");
  await page.waitForSelector("#game");
  await page.waitForSelector("#shortcuts");
  assert.ok(await page.isHidden("#shortcuts span:last-child"));
  await page.click("#fold-map");
  assert.ok(await page.isHidden("#map"));
  await page.keyboard.press("m");
  assert.ok(await page.isVisible("#map"));
  assert.equal(await page.getAttribute("#expand-map", "aria-expanded"), "true");
  await page.keyboard.press("Escape");
  await page.keyboard.press("h");
  await page.focus("#map");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Shift+ArrowUp");
  assert.match(await page.innerText(".map-position"), /0,1° · 2°/);
  await page.keyboard.press("Enter");
  await page.waitForSelector(".format-results summary");
  assert.ok(await page.isHidden("#shortcuts"));
  await page.reload();
  await page.clock.install();
  await page.selectOption("#rounds", "1");
  await page.selectOption("#format-timer", "30");
  await page.evaluate(() => { window.useSearch = true; });
  await page.click("#play");
  await page.waitForSelector("#game");
  await page.waitForSelector("header .countdown");
  await page.click("#fold-map");
  assert.ok(await page.isVisible("header .countdown"));
  assert.ok(await page.evaluate(() => document.querySelector(".countdown").getBoundingClientRect().bottom
    <= document.querySelector("#game").getBoundingClientRect().top));
  await page.clock.fastForward(31000);
  assert.ok(await page.isHidden("header .countdown"));
  const span = await page.evaluate(() => window.calls.bounds.map(p => p.lat));
  // Three degrees, give or take floating point rounding.
  assert.ok(Math.max(...span) - Math.min(...span) > 2.999, "timeout must show the surroundings: " + JSON.stringify(span));
  assert.match(await page.innerText("#answer"), /0 punten/);
  assert.ok(await page.isEnabled("#guess"));
  assert.equal(reservations, 2);
  await page.close();
  console.log("Toughest countries, themes and timeout OK");
}

async function worldGame(server) {
  let reservations = 0;
  const page = await newPage(server, { width: 390, height: 844 }, route => {
    if (route.request().method() === "POST") reservations++;
    return route.fulfill({ json: { allowed: true, remaining: 5, limit: 6 } });
  });
  await page.click('a[href="#waar"]');
  assert.equal(await page.inputValue("#difficulty select"), "mixed");
  await chooseMap(page, "Aan zee");
  assert.ok(await page.isHidden("#difficulty"));
  await chooseMap(page, "Wereld");
  assert.ok(await page.isVisible("#difficulty"));
  await page.selectOption("#difficulty select", "easy");
  const history = () => page.evaluate(() => JSON.parse(localStorage.getItem("somewhere.world.recent.v1") ?? "[]"));
  await page.addInitScript(() => { window.useSearch = true; });
  await page.evaluate(() => { window.failSearches = 4; window.useSearch = true; });
  await page.click("#play");
  await page.waitForSelector("#error:not(:empty)");
  assert.equal(await page.evaluate(() => window.calls.panoramas), 3);
  assert.deepEqual(await history(), []);
  await page.click("#play");
  await page.waitForSelector("#game");
  assert.equal(reservations, 2);
  assert.equal(await page.evaluate(() => window.calls.panoramas), 5);
  const ids = await history();
  assert.equal(ids.length, 1);
  assert.equal(await page.evaluate(async id => (await import("/src/game/locations.ts")).worldAreas[id].kind, ids[0]), "city");
  await page.click("#map");
  await page.click("#guess");
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem(
    Object.keys(localStorage).find(key => key.startsWith("somewhere.atlas.v1.")))));
  assert.deepEqual(saved.world, await page.evaluate(async id => {
    const { title, country } = (await import("/src/game/locations.ts")).worldAreas[id];
    return { place: title, country };
  }, ids[0]));
  await page.reload();
  await page.click("#play");
  await page.waitForSelector("#game");
  assert.equal(new Set(await history()).size, 2);
  await page.evaluate(async () => {
    const { remember, worldPicker } = await import("/src/game/world.ts");
    Object.defineProperty(window, "localStorage", { get() { throw Error("blocked"); } });
    const pick = worldPicker(document.createElement("label"));
    Math.random = () => 0;
    const first = pick([]);
    remember(first);
    if (pick([]).continent === first.continent) throw Error("No in-memory history");
    window.failSearches = 3;
    window.searchFailure = "REQUEST_DENIED";
    const { prepareStreet } = await import("/src/panorama.ts");
    try { await prepareStreet(pick); } catch { /* Expected denial. */ }
    if (window.failSearches !== 2) throw Error("Unexpected retries after denial");
  });
  await page.close();
}

async function smallAreas(server) {
  const page = await newPage(server, { width: 390, height: 844 }, route =>
    route.fulfill({ json: { allowed: true, remaining: 50, limit: 60 } }));
  const result = await page.evaluate(async () => {
    const { clearStartHistory, prepareStreet, rememberStart } = await import("/src/panorama.ts");
    const { spacing } = await import("/src/game/game.ts");
    const square = (code, metres) => {
      const half = metres / 2 / 111320 * 1e5, lat = 52e5, lng = 5e5, wide = half / Math.cos(52 * Math.PI / 180);
      return [{ code, title: code, country: "Nederland", province: "Utrecht", municipality: "Test", density: 1000, clue: "", lat: 52, lng: 5,
        boundary: [[lng - wide, lat - half, lng + wide, lat - half, lng + wide, lat + half, lng - wide, lat + half]] }];
    };
    const centre = { lat: 52, lng: 5 };
    async function start(area, separation) {
      clearStartHistory();
      rememberStart({ near: centre, pano: "centre", actual: centre });
      window.calls.searches = [];
      const { actual } = await prepareStreet(area, false, Math.random, false, undefined, separation);
      const distances = window.calls.searches.map(({ location }) => spacing(location, [centre]));
      return { chosen: spacing(actual, [centre]), distances };
    }
    // A failing or hanging search falls back on the familiar spot, a refused key does not.
    const after = [];
    for (const plan of [["", "UNKNOWN_ERROR"], ["", "", "", "OVER_QUERY_LIMIT"], ["", "hang"], ["", "REQUEST_DENIED"], ["UNKNOWN_ERROR"]]) {
      window.searchPlan = plan;
      after.push(await start(square("courtyard", 60), 100).then(() => "started", () => "stopped"));
      window.searchPlan = undefined;
    }
    // The same panorama is familiar, even when our own search point was far away.
    clearStartHistory();
    rememberStart({ near: { lat: 10, lng: 10 }, pano: "test", actual: { lat: 10, lng: 10 } });
    window.calls.searches = [];
    window.testPano = "test";
    await prepareStreet(square("village", 600), false, Math.random, false, undefined, 100);
    const repeats = window.calls.searches.length;
    window.testPano = undefined;
    // After a reload only the stored points and IDs are left.
    const stored = localStorage.getItem("somewhere.starts.v1");
    return { after, repeats, stored, village: await start(square("village", 600), 100), courtyard: await start(square("courtyard", 60), 100) };
  });
  // A village has room for a start 100 m away, a courtyard has not.
  assert.ok(result.village.chosen >= 100 && result.village.distances.length === 1, JSON.stringify(result.village));
  assert.equal(result.courtyard.distances.length, 6);
  assert.equal(result.courtyard.chosen, Math.max(...result.courtyard.distances));
  assert.ok(result.courtyard.chosen < 100);
  assert.equal(result.repeats, 6);
  assert.deepEqual(JSON.parse(result.stored), [{ lat: 10, lng: 10, pano: "test" }]);
  assert.deepEqual(result.after, ["started", "started", "started", "stopped", "stopped"]);
  await page.close();
  console.log("Starts in small areas OK");
}

async function sharedStreet(server) {
  let reservations = 0;
  const page = await newPage(server, { width: 390, height: 844 }, (route) => {
    assert.equal(route.request().method(), "POST");
    reservations++;
    return route.fulfill({ json: { allowed: true, remaining: 5 - reservations, limit: 5 } });
  });
  const result = await page.evaluate(async () => {
    const { prepareStreet, showStreet } = await import("/src/panorama.ts");
    const start = await prepareStreet({ lat: 52.01, lng: 4.01 });
    const joined = await prepareStreet(start.pano);
    const requested = window.calls.requestedPano;
    const viewers = window.calls.viewers;
    const root = document.createElement("div");
    document.body.append(root);
    const lateErrors = [];
    window.gm_authFailure(); // A peer may still be loading between lookup and display.
    const street = showStreet(root, joined.pano, undefined, undefined, e => lateErrors.push(e.message));
    await Promise.resolve();
    street.follow({ pano: "next", heading: 120, pitch: -40, zoom: 2 });
    street.follow({ pano: "invalid", heading: 120, pitch: 120, zoom: 3 });
    const view = street.view();
    window.gm_authFailure();
    street.close();
    await Promise.resolve();
    const failures = [];
    for (const pano of ["missing", "different", "unauthorized"]) {
      try {
        await prepareStreet(pano);
      } catch (error) {
        failures.push(error.message);
      }
    }
    return { start, joined, requested, viewers, view, failures, lateErrors,
      closed: !root.childElementCount && !window.mockStreet.getVisible() };
  });
  assert.equal(reservations, 5);
  assert.equal(result.viewers, 0);
  assert.deepEqual([result.joined.pano, result.joined.actual], [result.start.pano, result.start.actual]);
  assert.deepEqual(result.start.actual, { lat: 52, lng: 4 });
  assert.equal(result.requested, result.start.pano);
  assert.deepEqual(result.view, { pano: "next", heading: 120, pitch: -40, zoom: 2 });
  assert(result.closed);
  assert.equal(result.lateErrors.length, 1);
  assert.match(result.lateErrors[0], /facturering/);
  assert.match(result.failures[0], /startbeeld/);
  assert.match(result.failures[1], /startpanorama/);
  assert.match(result.failures[2], /facturering/);
  await page.close();
  console.log("Shared panorama and following a player OK");
}

try {
  const demo = await serve();
  try {
    const noKey = await newPage(demo, { width: 390, height: 844 });
    const code = await noKey.evaluate(async () => (await import("/src/challenges/codes.ts")).encodeChallenge([0]));
    await noKey.goto(demo.resolvedUrls.local[0] + "#waar?challenge=" + code);
    await noKey.waitForSelector("#start:not([hidden])");
    assert.match(await noKey.innerText("#start p"), /Google-sleutel/);
    await noKey.click("#play");
    await noKey.waitForSelector("#map svg");
    await noKey.close();
    await manageLists(demo);
    await practice(demo, 1366, 768);
    await practice(demo, 390, 844);
  } finally {
    await demo.close();
  }
  const mock = await serve(true);
  try {
    assert.deepEqual(await dailyRound(newPage, mock, 390), await dailyRound(newPage, mock, 1366));
    await dailyRound(newPage, mock, 390, true);
    await streak(mock);
    await loenen(mock);
    await walking(mock);
    await discovery(mock);
    await worldGame(mock);
    await sharedStreet(mock);
    await smallAreas(mock);
    await internationalRoads(mock);
    await mixedSelection(mock);
    await areaSelection(mock);
    await regionalHistory(mock);
    await playSeries(mock);
    for (const status of [429, 503]) {
      await checkStart(mock, 1, status);
      await checkStart(mock, 2, status);
    }
  } finally {
    await mock.close();
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
