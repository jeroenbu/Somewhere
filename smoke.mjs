import { chromium } from "playwright-core";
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

const browser = await chromium.launch({ channel: "msedge", headless: true });
const errors = [];
async function newPage(server, viewport, quota) {
  const page = await browser.newPage({ viewport });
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
    errors.push("Onverwacht netwerkverzoek");
    return route.abort();
  });
  await page.goto(url);
  return page;
}

async function practice(server, width, height) {
  const page = await newPage(server, { width, height });
  await page.click('a[href="#oefenen"]');
  // Simuleer een voorgrondlaag van Street View in de oefenronde.
  await page.addStyleTag({
    content: "#street::after { content: ''; position: absolute; inset: 0; z-index: 1000; }",
  });
  assert(await page.isDisabled("#guess"));
  await page.click("svg.atlas");
  await page.click("#extras summary");
  await page.selectOption("#radius", "3000");
  await page.fill("#note", "Duinen");
  assert.equal(await page.locator("#map path").count(), 2);
  await page.click("#guess");
  assert.match(await page.innerText("#answer"), /Texel.*km.*cirkel/);
  await page.click("#clue summary");
  assert.match(await page.innerText("#clue"), /Duinen/);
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
    return route.fulfill({ json: { allowed: true, remaining: 3 - reservations, limit: 3 } });
  });
  await page.click('a[href="#waar"]');
  await page.selectOption("#region", "Aan zee");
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
  await page.waitForSelector("#error:not(:empty)");
  assert.match(await page.innerText("#error"), status === 429 ? /daglimiet/ : /niet bereikbaar/);
  assert.equal(reservations, deniedRound);
  const calls = await page.evaluate(() => window.calls);
  assert.equal(calls.panoramas, deniedRound - 1);
  assert.equal(calls.libraries > 0, deniedRound > 1);
  await page.close();
  console.log("Reservering", deniedRound, status, "OK");
}

async function playSeries(server) {
  let reservations = 0;
  const page = await newPage(server, { width: 390, height: 844 }, (route) => {
    if (route.request().method() === "POST") reservations++;
    return route.fulfill({ json: { allowed: true, remaining: 3 - reservations, limit: 3 } });
  });
  await page.click('a[href="#waar"]');
  await page.selectOption("#rounds", "3");
  await page.selectOption("#region", "Nederland");
  await page.selectOption("#movement", "turn");
  await page.click("#play");
  for (let i = 1; i <= 3; i++) {
    await page.waitForFunction((n) => window.calls.panoramas === n, i);
    assert.equal(reservations, i);
    assert.deepEqual(await page.evaluate(() => window.calls.movement), [false, false]);
    assert.equal(await page.inputValue("#radius"), "0");
    await page.click("#map");
    if (i === 1) {
      await page.click("#extras summary");
      await page.selectOption("#area", "Zeeland");
      await page.selectOption("#radius", "250");
      assert.equal(await page.evaluate(() => window.calls.radius), 250000);
      await page.fill("#year", "2005");
    }
    await page.click("#guess");
    const answer = await page.innerText("#answer");
    if (i === 1) assert.match(answer, /Provincie.*cirkel.*2018-05.*2005/);
    else assert.doesNotMatch(answer, /Provincie|cirkel|2005/);
    if (i === 3) assert.match(answer, /Totaal/);
    await page.click("#guess");
  }
  await page.waitForSelector("#menu");
  await page.close();
  console.log("Drie rondes op de plek OK");
}

try {
  const demo = await serve();
  try {
    await practice(demo, 1366, 768);
    await practice(demo, 390, 844);
  } finally {
    await demo.close();
  }
  const mock = await serve(true);
  try {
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
