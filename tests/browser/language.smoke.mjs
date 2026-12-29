import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { createServer } from "vite";

const server = await createServer({
  mode: "demo", cacheDir: "node_modules/.vite-language",
  server: { port: 0, strictPort: false, hmr: false },
});
const browser = await chromium.launch({ channel: "msedge", headless: true });
try {
  await server.listen();
  const url = server.resolvedUrls.local[0];
  const page = await browser.newPage({ viewport: { width: 360, height: 800 } });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.route("**/*", route => route.request().url().startsWith(url) ? route.continue() : route.abort());
  await page.goto(url);
  await page.waitForSelector("#menu");
  assert.equal(await page.inputValue("#language"), "nl");
  await page.setViewportSize({ width: 1366, height: 768 });
  const links = page.locator("#menu a");
  assert.equal(await links.count(), 10);
  const intro = page.locator("#guide-intro");
  assert.ok(await intro.isVisible());
  for (const link of await links.all()) {
    const guide = page.locator("#" + await link.getAttribute("aria-describedby"));
    await link.hover();
    assert.ok(await guide.isVisible());
    assert.equal(await page.locator(".menu-guide:visible").count(), 1);
    const box = await guide.boundingBox();
    const nav = await page.locator("#menu nav:not(.menu-tools)").boundingBox();
    assert.ok(box.x > nav.x + nav.width && box.x + box.width <= 1366);
    const title = await link.evaluate(a => a.firstChild.textContent.trim().replace(" →", ""));
    assert.equal(await guide.locator("h2").innerText(), title);
  }
  await page.mouse.move(10, 10);
  assert.ok(await intro.isVisible());
  await page.focus('#menu a[href="#groep"]');
  assert.match(await page.innerText("#guide-groep"), /Bullseye/);
  assert.ok(await page.isVisible("#guide-groep"));
  await page.keyboard.press("Escape");
  assert.ok(await intro.isVisible());
  await page.setViewportSize({ width: 360, height: 800 });
  const info = page.locator('[aria-controls="guide-waar"]');
  await info.click();
  assert.ok(await page.isVisible("#guide-waar"));
  assert.match(await page.innerText("#guide-waar"), /Google-sleutel/);
  await page.click('[aria-controls="guide-atlas"]');
  assert.ok(await page.isHidden("#guide-waar"));
  assert.ok(await page.isVisible("#guide-atlas"));
  await page.click('[aria-controls="guide-atlas"]');
  assert.ok(await page.isHidden("#guide-atlas"));
  for (const [i, [code, title, invite, atlas]] of [
    ["en", "Explore", "Host a game", "My atlas"],
    ["de", "Auf Entdeckung", "Spiel erstellen", "Mein Atlas"],
    ["fr", "En exploration", "Créer une partie", "Mon atlas"],
    ["nl", "Op ontdekking", "Een spel organiseren", "Mijn atlas"],
  ].entries()) {
    await page.selectOption("#language", code);
    await page.waitForSelector('html[lang="' + code + '"] #menu');
    assert.equal(await page.innerText("#menu h1"), title);
    await info.click();
    assert.match(await page.innerText("#guide-waar"), [/Choose a map/, /Wähle Karte/, /Choisis la carte/, /Kies een kaart/][i]);
    await info.click();
    assert.equal(await page.textContent('#difficulty option[value="mixed"]'),
      ["Mixed", "Gemischt", "Mixte", "Gemengd"][i]);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.click('[href="#vandaag"]');
    await page.waitForSelector("#play");
    await page.click("#play");
    await page.waitForSelector("#map svg");
    assert.equal(await page.innerText("#hints button"), ["Help me look", "Hilf mir beim Suchen", "Aide-moi à observer", "Help me kijken"][i]);
    await page.click("#hints button");
    assert.match(await page.innerText("#hints span"), [/lighthouse/, /Leuchtturm/, /phare/, /vuurtoren/][i]);
    await page.click("#map svg");
    await page.click("#guess");
    await page.click("#back");
    await page.click('[href="#atlas"]');
    await page.waitForSelector(".travel-log");
    assert.equal(await page.innerText(".travel-log h1"), atlas);
    assert.equal(await page.locator(".travel-log li").count(), i + 1);
    await page.click("#back");
    await page.click('[href="#groep"]');
    await page.waitForSelector("#g-invite");
    assert.equal(await page.innerText("#g-invite"), invite);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.click("#back");
    await page.waitForSelector("#menu");
    console.log("Language", code, "OK");
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await server.close();
}
