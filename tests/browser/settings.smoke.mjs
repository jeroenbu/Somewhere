import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { languageKey } from "../../src/i18n/i18n.ts";
import { recoveryKey, settingsKey } from "../../src/settings/keys.ts";

const server = await createServer({ mode: "demo", cacheDir: "node_modules/.vite-settings",
  server: { port: 0, strictPort: false, hmr: false } });
const browser = await chromium.launch({ channel: "msedge", headless: true });
try {
  await server.listen();
  const url = server.resolvedUrls.local[0];
  const errors = [];
  for (const width of [1366, 360]) {
    const context = await browser.newContext({ viewport: { width, height: 800 }, colorScheme: "light" });
    const page = await context.newPage();
    page.setDefaultTimeout(6000);
    page.on("pageerror", e => errors.push(e.message));
    await context.route("**/*", route => route.request().url().startsWith(url) ? route.continue() : route.abort());
    // The local server reports how far this checkout is behind origin/main.
    await page.route(url + "api/updates", route => {
      assert.equal(route.request().headers()["x-somewhere"], "1");
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ahead: 0, behind: 3 }) });
    });
    await page.goto(url);
    await page.waitForSelector('#menu:not([hidden])');
    const update = page.locator("#menu .update-notice");
    await update.waitFor();
    assert.match(await update.innerText(), /3 commits\)\. Stop de server, voer git pull en npm ci uit en start opnieuw\./);
    assert.deepEqual(await update.locator("code").allInnerTexts(), ["git pull", "npm ci"]);
    const box = await update.boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= width, "Update notice fits the screen");
    await page.unroute(url + "api/updates");
    const palette = () => page.evaluate(() => ({
      text: getComputedStyle(document.querySelector("#home")).color,
      backdrop: getComputedStyle(document.body).backgroundImage,
    }));
    const light = await palette();
    await page.emulateMedia({ colorScheme: "dark" });
    await page.waitForSelector('html[data-theme="dark"]');
    const dark = await palette();
    assert.notEqual(dark.text, light.text);
    assert.notEqual(dark.backdrop, light.backdrop, "Dark menu needs a dark backdrop behind its light text");
    await page.click('#menu a[href="#waar"]');
    await page.waitForSelector("#start:not([hidden])");
    assert.deepEqual(await palette(), dark);
    await page.goto(url);
    await page.waitForSelector('#menu:not([hidden])');
    await page.emulateMedia({ colorScheme: "light" });
    await page.waitForSelector('html[data-theme="light"]');
    assert.deepEqual(await palette(), light);
    await page.click('#menu a[href="#instellingen"]');
    await page.waitForSelector("#pref-rounds");
    await page.emulateMedia({ colorScheme: "dark" });
    await page.waitForSelector('html[data-theme="dark"]');
    assert.equal(await page.locator("#pref-theme, #pref-language").count(), 0);
    const active = page.locator('#themes button[aria-pressed="true"]');
    assert.equal(await active.getAttribute("value"), "system");
    await page.click('#themes button[value="light"]');
    assert.equal(await active.getAttribute("value"), "light");
    assert.equal(await page.getAttribute("html", "data-theme"), "light");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.selectOption("#pref-rounds", "3");
    await page.selectOption("#pref-movement", "turn");
    await page.check("#pref-large");
    assert.match(await page.innerText(".tick + .choice-help"), /M-toets/);
    for (const [code, title] of [["de", "Einstellungen"], ["fr", "Réglages"], ["en", "Settings"]]) {
      await page.selectOption("#language", code);
      assert.equal(await page.innerText(".preferences h1"), title);
      assert.equal(await page.inputValue("#language"), code);
    }
    assert.equal(await active.getAttribute("aria-label"), "Theme · Light");
    await active.hover();
    assert.match(await active.evaluate(node => getComputedStyle(node, "::after").content), /Theme · Light/);
    await page.reload();
    await page.waitForSelector("#pref-rounds");
    assert.equal(await page.getAttribute("html", "data-theme"), "light");
    assert.equal(await page.inputValue("#rounds"), "3");
    assert.equal(await page.inputValue("#movement"), "turn");
    assert.ok(await page.isChecked("#pref-large"));
    assert.equal(await page.locator(".preferences details").count(), 0);
    const download = page.waitForEvent("download");
    await page.click("#backup-download");
    const buffer = await readFile(await (await download).path());
    await page.evaluate(() => {
      const transfer = new DataTransfer();
      transfer.items.add(new File([new Uint8Array(16 * 1024 * 1024 + 1)], "large.json"));
      const input = document.getElementById("backup-file");
      input.files = transfer.files;
      input.dispatchEvent(new Event("change"));
    });
    assert.match(await page.innerText(".preferences"), /16 MiB/);
    const upload = bytes => page.setInputFiles("#backup-file", { name: "test.json", mimeType: "application/json", buffer: bytes });
    await page.uncheck("#pref-large");
    await upload(Buffer.from("{}"));
    await page.waitForSelector('.preferences [role="status"]:not(:empty)');
    assert.ok(await page.isHidden(".preview"));
    await upload(buffer);
    await page.waitForSelector(".preview");
    assert.ok(await page.isDisabled("#backup-apply"));
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.check(".preview input");
    await page.click("#backup-cancel");
    assert.ok(!await page.isChecked("#pref-large"));
    await upload(buffer);
    await page.waitForSelector(".preview");
    assert.ok(await page.isDisabled("#backup-apply"));
    // Simulate another tab in the critical section of an import. A waiting
    // confirmation must check its snapshot again after acquiring the lock.
    const other = await context.newPage();
    other.setDefaultTimeout(6000);
    await other.goto(url);
    const holdLock = () => other.evaluate(key => new Promise(ready => {
      void navigator.locks.request(key, () => new Promise(release => {
        window.releaseBackup = release;
        ready();
      }));
    }), recoveryKey);
    await holdLock();
    const queuedDownload = page.waitForEvent("download");
    await page.click("#backup-download");
    await other.waitForFunction(async key => (await navigator.locks.query()).pending.some(lock => lock.name === key), recoveryKey);
    await other.evaluate(() => window.releaseBackup());
    await queuedDownload;
    await holdLock();
    await page.check(".preview input");
    await page.click("#backup-apply");
    await other.waitForFunction(async key => (await navigator.locks.query()).pending.some(lock => lock.name === key), recoveryKey);
    await other.evaluate(key => {
      const current = JSON.parse(localStorage.getItem(key));
      localStorage.setItem(key, JSON.stringify({ ...current, rounds: 5 }));
      window.releaseBackup();
    }, settingsKey);
    await page.waitForSelector('.preferences [role="status"]:not(:empty)');
    assert.match(await page.innerText('.preferences [role="status"]'), /Data changed/);
    assert.equal(await page.evaluate(key => JSON.parse(localStorage.getItem(key)).rounds, settingsKey), 5);
    await upload(buffer);
    await page.waitForSelector(".preview");
    await page.check(".preview input");
    await page.click("#backup-apply");
    await page.waitForSelector("#pref-large:checked");
    assert.ok(await page.isChecked("#pref-large"));
    assert.equal(await page.innerText('.preferences [role="status"]'), "Import complete.");
    // A second tab starting mid-import cannot roll back a live journal.
    await holdLock();
    await other.evaluate(([journal, key]) => {
      localStorage.setItem(journal, JSON.stringify([[key, null]]));
    }, [recoveryKey, settingsKey]);
    await page.reload();
    await other.waitForFunction(async key => (await navigator.locks.query()).pending.some(lock => lock.name === key), recoveryKey);
    assert.equal(await page.locator("#pref-large").count(), 0);
    const documentStart = await page.evaluate(() => performance.timeOrigin);
    if (width === 1366) {
      // Deliver the lock handover before the journal removal, as can happen
      // when the browser propagates localStorage changes between processes.
      await other.evaluate(() => window.releaseBackup());
      await page.waitForFunction(async key => {
        const locks = await navigator.locks.query();
        return !locks.pending.some(lock => lock.name === key) && locks.held.some(lock => lock.name === key);
      }, recoveryKey);
      assert.ok(await other.evaluate(key => localStorage.getItem(key), settingsKey));
      await other.evaluate(key => localStorage.removeItem(key), recoveryKey);
    } else {
      await other.evaluate(key => {
        localStorage.removeItem(key);
        window.releaseBackup();
      }, recoveryKey);
    }
    await page.waitForSelector("#pref-large");
    assert.equal(await page.evaluate(() => performance.timeOrigin), documentStart);
    assert.ok(await page.isChecked("#pref-large"), "The waiting tab must keep the committed settings");
    assert.ok(await other.evaluate(key => localStorage.getItem(key), settingsKey));
    await other.close();
    await page.evaluate(([journal, key, lang]) => {
      localStorage.setItem(journal, JSON.stringify([[key, localStorage.getItem(key)], [lang, "en"]]));
      localStorage.setItem(lang, "de");
      localStorage.removeItem(key);
    }, [recoveryKey, settingsKey, languageKey]);
    await page.reload({ waitUntil: "commit" });
    await page.waitForSelector("#pref-large:checked");
    assert.equal(await page.inputValue("#language"), "en");
    assert.equal(await page.innerText(".preferences h1"), "Settings");
    assert.equal(await page.evaluate(key => localStorage.getItem(key), recoveryKey), null);
    await page.evaluate(() => { location.hash = "#oefenen"; });
    await page.waitForSelector("#game:not([hidden]) #panel.expanded");
    await page.click("svg.atlas");
    await page.click('#themes button[value="dark"]');
    assert.equal(await page.getAttribute("html", "data-theme"), "dark");
    assert.ok(await page.isEnabled("#guess"));
    await page.click('#themes button[value="light"]');
    await page.click("#extras summary");
    await page.fill("#note", "Dunes");
    await page.click("#guess");
    await page.waitForSelector("#answer:not(:empty)");
    await page.goto(url + "#instellingen");
    await page.waitForSelector("#backup-download");
    const second = page.waitForEvent("download");
    await page.click("#backup-download");
    const { data } = JSON.parse(await readFile(await (await second).path(), "utf8"));
    assert.ok(Object.values(data).some(row => row.note === "Dunes"));
    await context.close();
  }
  assert.deepEqual(errors, []);
  console.log("Settings, onboarding and local backup passed on desktop and phone.");
} finally {
  await browser.close();
  await server.close();
}
