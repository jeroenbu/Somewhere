import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { listStorage } from "../../src/lists.ts";

const server = await createServer({
  mode: "demo", cacheDir: "node_modules/.vite-lists",
  server: { port: 0, strictPort: false, hmr: false },
});
const browser = await chromium.launch({ channel: "msedge", headless: true });
try {
  await server.listen();
  const url = server.resolvedUrls.local[0];
  const context = await browser.newContext({ viewport: { width: 360, height: 800 } });
  context.setDefaultTimeout(10000);
  const errors = [];
  context.on("page", page => page.on("pageerror", e => errors.push(e.message)));
  await context.route("**/*", route => route.request().url().startsWith(url) ? route.continue() : route.abort());
  const a = await context.newPage();
  const b = await context.newPage();
  const seed = value => a.evaluate(([key, data]) => localStorage.setItem(key, data), [listStorage, value]);
  const stored = () => a.evaluate(key => localStorage.getItem(key), listStorage);
  const saved = page => page.locator("#areas [role=status]").filter({ hasText: "Gebied opgeslagen." }).waitFor();
  const valid = { id: "valid", name: "Coast", keys: ["P:Friesland"] };
  const retired = { id: "retired", name: "Former", keys: ["BU-retired"] };
  const bad = { id: "bad", name: 7, keys: false };
  await a.goto(url);
  await seed(JSON.stringify([valid, retired, bad]));
  await Promise.all([a, b].map(page => page.goto(url + "#gebieden")));
  // Saved areas are listed right away. The editor opens on request.
  await a.waitForSelector(".saved button");
  assert.deepEqual(await a.locator(".saved button").allInnerTexts().then(rows => rows.map(row => row.split(/\s*\n\s*/))),
    [["Coast", "Friesland"], ["Former", "Gebied niet beschikbaar"]]);
  assert.ok(await a.isHidden(".editor"));
  await a.click(`[data-list="${retired.id}"]`);
  assert.equal(await a.evaluate(() => document.activeElement.dataset.list), retired.id);
  // Unsaved edits survive a second click and a change of mind.
  await a.fill(".list-name", "Renamed");
  await a.click(`[data-list="${retired.id}"]`);
  let question = "";
  a.once("dialog", dialog => { question = dialog.message(); void dialog.dismiss(); });
  await a.click(`[data-list="${valid.id}"]`);
  assert.match(question, /weggooien/);
  assert.equal(await a.inputValue(".list-name"), "Renamed");
  a.once("dialog", dialog => dialog.accept());
  await a.click(`[data-list="${valid.id}"]`);
  assert.equal(await a.inputValue(".list-name"), valid.name);
  await a.click(`[data-list="${retired.id}"]`);
  assert.match(await a.innerText(".unavailable"), /BU-retired/);
  await a.selectOption("#language", "en");
  assert.match(await a.innerText(".unavailable"), /Area unavailable/);
  await a.selectOption("#language", "nl");
  await Promise.all([a, b].map(page => page.click(".clear")));
  async function draft(page, name) {
    await page.fill(".search", "Toscane");
    await page.click('.matches [data-key="R:IT:Toscana"]');
    await page.fill(".list-name", name);
  }
  await Promise.all([draft(a, "Alpha"), draft(b, "Beta")]);
  await Promise.all([a.click(".save"), b.click(".save")]);
  await Promise.all([saved(a), saved(b)]);
  const rows = JSON.parse(await stored());
  assert.deepEqual(rows.slice(0, 3), [valid, retired, bad]);
  assert.deepEqual(rows.slice(3).map(row => row.name).sort(), ["Alpha", "Beta"]);

  await Promise.all([a, b].map(page => page.click(`[data-list="${valid.id}"]`)));
  await a.fill(".list-name", "Updated");
  await a.click(".save");
  await saved(a);
  await b.fill(".list-name", "Other edit");
  await b.click(".save");
  await b.getByText(/elders gewijzigd/).waitFor();
  assert.equal(await b.inputValue(".list-name"), "Other edit");
  assert.equal(JSON.parse(await stored()).find(row => row.id === valid.id).name, "Updated");

  const before = await stored();
  await b.evaluate(() => {
    Storage.prototype.setItem = () => { throw new DOMException("Full", "QuotaExceededError"); };
  });
  await b.click(".save");
  await b.getByText(/niet beschikbaar\. Je kunt/).waitFor();
  assert.equal(await b.inputValue(".list-name"), "Other edit");
  assert.equal(await stored(), before);

  await seed("{");
  await a.click(".clear");
  await draft(a, "New");
  await a.click(".save");
  await a.getByText(/Opslaan en verwijderen/).waitFor();
  assert.ok(await a.isDisabled(".save"));
  await b.reload();
  await draft(b, "Another");
  assert.ok(await b.isDisabled(".save"));
  assert.equal(await stored(), "{");
  assert.deepEqual(errors, []);
  console.log("Retired areas, unreadable storage and simultaneous tab edits OK");
} finally {
  await browser.close();
  await server.close();
}
