import { chromium } from "playwright-core";
import { createServer } from "vite";
import assert from "node:assert/strict";

const server = await createServer({
  mode: "demo", cacheDir: "node_modules/.vite-group-bench",
  server: { host: "127.0.0.1", port: 0, strictPort: false, hmr: false },
});
const browser = await chromium.launch({ channel: "msedge", headless: true });
const players = [];
const samples = 20;

async function player() {
  const page = await browser.newPage();
  const url = server.resolvedUrls.local[0];
  await page.route("**/*", route => route.request().url().startsWith(url) ? route.continue() : route.abort());
  await page.goto(url + "#groep");
  await page.click("#g-advanced summary");
  await page.fill("#g-stun", "");
  // Use browser timestamps for the DOM-to-DOM path, excluding Playwright polling.
  await page.evaluate(() => {
    window.arrivals = {};
    new MutationObserver(records => {
      for (const record of records) for (const row of record.addedNodes) {
        const name = row.textContent.split(" ").at(-1);
        window.arrivals[name] = performance.timeOrigin + performance.now();
      }
    }).observe(document.querySelector("#g-chat [role=log]"), { childList: true });
    const send = RTCDataChannel.prototype.send;
    window.relayCount = 0;
    RTCDataChannel.prototype.send = function(data) {
      if (JSON.parse(data).packet.kind === "chat") window.relayCount++;
      return send.call(this, data);
    };
  });
  players.push(page);
  return page;
}

try {
  await server.listen();
  const host = await player();
  for (const count of [2, 4, 8]) {
    while (players.length < count) {
      const guest = await player();
      await host.click("#g-invite");
      await host.waitForSelector("#g-code");
      await guest.click("#g-join");
      await guest.fill("#g-input", await host.inputValue("#g-code"));
      await guest.click("#g-connect");
      await guest.waitForSelector("#g-code");
      await host.fill("#g-input", await guest.inputValue("#g-code"));
      await host.click("#g-connect");
      await guest.waitForSelector("#g-leave");
      await host.waitForSelector("#g-start");
    }
    const before = await host.evaluate(() => window.relayCount);
    const durations = [];
    for (let i = 0; i < samples; i++) {
      const name = count + "-" + i;
      const start = await players[1].evaluate(name => {
        const input = document.querySelector("#g-chat input");
        input.value = name;
        input.dispatchEvent(new Event("input"));
        const start = performance.timeOrigin + performance.now();
        input.form.requestSubmit();
        return start;
      }, name);
      const arrivals = await Promise.all(players.map(async page => {
        await page.waitForFunction(name => window.arrivals[name], name);
        return page.evaluate(name => window.arrivals[name], name);
      }));
      durations.push(Math.max(...arrivals) - start);
    }
    durations.sort((a, b) => a - b);
    const sends = (await host.evaluate(() => window.relayCount) - before) / samples;
    assert.equal(sends, count - 1);
    const percentile = fraction => durations[Math.ceil(samples * fraction) - 1].toFixed(1);
    console.log({ players: count, sends, samples, p50Ms: percentile(0.5), p95Ms: percentile(0.95) });
  }
} finally {
  await browser.close();
  await server.close();
}
