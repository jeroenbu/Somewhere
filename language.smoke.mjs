import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { archive } from "./history/archive.ts";
import { archiveStrings } from "./archive-strings.ts";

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
  for (const [i, [code, title, invite, atlas]] of [
    ["en", "Explore", "Host a game", "My atlas"],
    ["de", "Auf Entdeckung", "Spiel erstellen", "Mein Atlas"],
    ["fr", "En exploration", "Créer une partie", "Mon atlas"],
    ["nl", "Op ontdekking", "Een spel organiseren", "Mijn atlas"],
  ].entries()) {
    await page.selectOption("#language", code);
    await page.waitForSelector('html[lang="' + code + '"] #menu');
    assert.equal(await page.innerText("#menu h1"), title);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.click('[href="#vandaag"]');
    await page.waitForSelector(".album-print img");
    const id = Number(await page.getAttribute(".album-print img", "data-print"));
    const photo = archive.find(p => p.id === id);
    assert.equal(await page.getAttribute(".album-print img", "alt"), archiveStrings[photo.alt][i] ?? photo.alt);
    await page.click(".album-map svg");
    await page.fill("#album-year", String(photo.year));
    await page.click(".album form button");
    const note = archiveStrings[photo.note][i] ?? photo.note;
    assert((await page.innerText(".album-answer")).includes(note));
    await page.click("#back");
    await page.click('[href="#atlas"]');
    await page.waitForSelector(".travel-log");
    assert.equal(await page.innerText(".travel-log h1"), atlas);
    assert.equal(await page.innerText(".log-note"), note);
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
