import { chromium } from "playwright-core";
import { createServer } from "vite";
import { resolve } from "node:path";
import { performance } from "node:perf_hooks";

const server = await createServer({
  root: resolve(process.argv[2] ?? "."),
  mode: "demo", cacheDir: "node_modules/.vite-menu-bench",
  server: { host: "127.0.0.1", port: 0, strictPort: false, hmr: false },
});
const browser = await chromium.launch({ channel: "msedge", headless: true });
try {
  await server.listen();
  const url = server.resolvedUrls.local[0];
  const samples = [];
  for (let run = 0; run < 5; run++) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const devtools = await page.context().newCDPSession(page);
    await devtools.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await page.route("**/*", route => route.request().url().startsWith(url) ? route.continue() : route.abort());
    await page.goto(url + "#gebieden");
    await page.waitForSelector(".search");
    const ready = await page.evaluate(() => performance.now());
    const start = performance.now();
    await page.fill(".search", "Loenen");
    await page.waitForSelector('.matches [data-key="BAG:2251"]');
    const search = performance.now() - start;
    const bytes = await page.evaluate(() => performance.getEntriesByType("resource")
      .filter(e => e.name.includes("/data/") && e.initiatorType === "fetch")
      .reduce((n, e) => n + e.decodedBodySize, 0));
    samples.push({ readyMs: Math.round(ready), searchMs: Math.round(search), dataBytes: bytes });
    await page.close();
  }
  console.log(samples);
} finally {
  await browser.close();
  await server.close();
}
