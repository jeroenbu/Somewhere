import assert from "node:assert/strict";
import { createServer as createHttpServer } from "node:http";
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import { chromium } from "playwright-core";
import { build, createServer as createViteServer } from "vite";

const MIME = {
  ".bin": "application/octet-stream",
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json",
};

function startStaticServer(rootDir) {
  const root = resolve(rootDir);
  const counters = { quota: 0, apiProbe: 0, incomplete: false };
  const server = createHttpServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    if (url.pathname === "/api/quota") {
      counters.quota += 1;
      res.writeHead(200, {
        "Cache-Control": "no-store",
        "Content-Type": "application/json",
      });
      res.end(
        JSON.stringify({
          allowed: true,
          remaining: Math.max(0, 10 - counters.quota),
          limit: 10,
        }),
      );
      return;
    }
    if (url.pathname === "/api/cacheable-probe") {
      counters.apiProbe += 1;
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ hit: counters.apiProbe }));
      return;
    }
    if (url.pathname === "/.env") {
      res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("SYNTHETIC_SECRET=1\n");
      return;
    }
    if (url.pathname === "/assets/synthetic.bin") {
      res.writeHead(200, { "Content-Type": "application/octet-stream" });
      res.end(Buffer.from([1, 2, 3, 4]));
      return;
    }
    if (url.pathname === "/assets/spa-fallback.js") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end("<!doctype html><title>Not found</title>");
      return;
    }
    if (url.pathname === "/assets/private-data.js") {
      res.writeHead(200, {
        "Cache-Control": "private, max-age=60",
        "Content-Type": "text/javascript; charset=utf-8",
      });
      res.end("export const secret = true;\n");
      return;
    }

    if (/^\/assets\/lazy-\d+\.js$/.test(url.pathname)) {
      res.writeHead(200, { "Content-Type": "text/javascript" });
      res.end("export default 1");
      return;
    }
    if (url.pathname === "/" && counters.unavailable) return res.writeHead(503).end();
    if (url.pathname === "/" && counters.incomplete) {
      res.writeHead(200, { "Content-Type": "text/html" });
      res.end('<title>Incomplete</title><script src="/assets/not-yet-available.js"></script>');
      return;
    }
    const relative = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
    const filePath = resolve(root, relative);
    if (!filePath.startsWith(root)) {
      res.writeHead(403).end();
      return;
    }
    try {
      if (!statSync(filePath).isFile()) {
        res.writeHead(404).end();
        return;
      }
      const headers = {
        "Content-Type": MIME[extname(filePath)] ?? "application/octet-stream",
      };
      if (url.pathname === "/sw.js") headers["Cache-Control"] = "no-cache";
      res.writeHead(200, headers);
      res.end(readFileSync(filePath));
    } catch {
      res.writeHead(404).end();
    }
  });
  return { server, counters };
}

const tempDist = mkdtempSync(join(tmpdir(), "somewhere-pwa-dist-"));
const profileDir = mkdtempSync(join(tmpdir(), "somewhere-pwa-profile-"));
let staticServer;
let devServer;
let context;

try {
  await build({
    logLevel: "silent",
    build: { outDir: tempDist, emptyOutDir: true },
  });

  const builtHtml = readFileSync(join(tempDist, "index.html"), "utf8");
  const expectedAssets = [
    ...new Set(
      [
        ...builtHtml.matchAll(
          /(?:src|href)=["'](\/assets\/[A-Za-z0-9._-]+\.(?:js|css|svg))["']/g,
        ),
      ].map((m) => m[1]),
    ),
  ];
  assert.ok(expectedAssets.some((p) => p.endsWith(".js")), "Built JS asset expected");

  const served = startStaticServer(tempDist);
  staticServer = served.server;
  await new Promise((r) => staticServer.listen(0, "127.0.0.1", r));
  const prodUrl = `http://127.0.0.1:${staticServer.address().port}/`;

  context = await chromium.launchPersistentContext(profileDir, {
    channel: "msedge",
    headless: true,
  });

  const allowedOrigins = new Set([new URL(prodUrl).origin]);
  let blockedGoogleRequests = 0;
  const unexpectedRequests = [];

  await context.route("**/*", (route) => {
    const target = route.request().url();
    const origin = new URL(target).origin;
    if (allowedOrigins.has(origin)) return route.continue();
    if (origin === "https://maps.googleapis.com") {
      blockedGoogleRequests += 1;
      return route.abort();
    }
    unexpectedRequests.push(target);
    return route.abort();
  });

  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  await page.setViewportSize({ width: 1366, height: 768 });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await page.goto(prodUrl);
  await page.waitForSelector("#menu");

  // Verify HTML manifest link and theme-color metadata.
  assert.equal(
    await page.getAttribute('link[rel="manifest"]', "href"),
    "/manifest.webmanifest",
  );
  assert.equal(
    await page.getAttribute('meta[name="theme-color"]', "content"),
    "#134844",
  );

  // Verify manifest JSON and matching scalable SVG icons.
  const manifestRes = await page.request.get(prodUrl + "manifest.webmanifest");
  assert.equal(manifestRes.status(), 200);
  const manifest = await manifestRes.json();
  assert.equal(manifest.id, "/");
  assert.equal(manifest.name, "Somewhere");
  assert.equal(manifest.short_name, "Somewhere");
  assert.equal(manifest.start_url, "/");
  assert.equal(manifest.scope, "/");
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.theme_color, "#134844");
  assert.equal(manifest.background_color, "#faf3e3");
  const purposes = new Set(manifest.icons.map((icon) => icon.purpose));
  assert.ok(purposes.has("any") && purposes.has("maskable"));
  for (const icon of manifest.icons) {
    assert.equal(icon.type, "image/svg+xml");
    assert.equal(icon.sizes, "any");
    const iconRes = await page.request.get(new URL(icon.src, prodUrl).href);
    assert.equal(iconRes.status(), 200);
    assert.match(iconRes.headers()["content-type"] ?? "", /^image\/svg\+xml\b/i);
    const body = await iconRes.text();
    assert.match(body, /<svg\b[^>]*viewBox="0 0 512 512"/);
    assert.match(body, /#134844/);
    assert.match(body, /#fff5df/);
    assert.match(body, /#f3b35b/);
  }

  // Wait for production service worker registration and active control.
  const swInfo = await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise((resolve) => {
        navigator.serviceWorker.addEventListener("controllerchange", resolve, {
          once: true,
        });
      });
    }
    return {
      scriptURL: reg.active?.scriptURL ?? null,
      scope: reg.scope,
      controller: navigator.serviceWorker.controller?.scriptURL ?? null,
    };
  });
  assert.equal(swInfo.scriptURL, prodUrl + "sw.js");
  assert.equal(swInfo.scope, prodUrl);
  assert.equal(swInfo.controller, prodUrl + "sw.js");

  // Verify Edge manifest parsing and installability have zero errors.
  const cdp = await context.newCDPSession(page);
  const appManifest = await cdp.send("Page.getAppManifest");
  assert.deepEqual(appManifest.errors, []);
  const installability = await cdp.send("Page.getInstallabilityErrors");
  assert.deepEqual(installability.installabilityErrors, []);

  await page.click('a[href="#atlas"]');
  await page.click('[data-view="map"]');
  await page.waitForSelector('path[data-country="MT"]', { state: "attached" });
  await page.waitForFunction(async () => (await (await caches.open("somewhere-shell-v1")).keys())
    .some(request => request.url.includes("/assets/countries-50m-")));
  await page.goto(prodUrl);
  await page.waitForSelector("#menu");

  // Probe forbidden/sensitive targets while online to confirm SW ignores them.
  const probeResults = await page.evaluate(async () => {
    const q1 = await (await fetch("/api/quota", { headers: { "X-Somewhere": "1" } })).json();
    const q2 = await (await fetch("/api/quota", { headers: { "X-Somewhere": "1" } })).json();
    const q3 = await (await fetch("/api/quota", { method: "POST", headers: { "X-Somewhere": "1" } })).json();
    const p1 = await (await fetch("/api/cacheable-probe")).json();
    const p2 = await (await fetch("/api/cacheable-probe")).json();
    await fetch("/.env");
    await fetch("/assets/synthetic.bin");
    await fetch("/assets/spa-fallback.js");
    await fetch("/assets/private-data.js");
    await fetch("/coast.svg?token=synthetic");
    await fetch("/coast.svg", { headers: { Authorization: "Bearer synthetic" } });
    let googleFailed = false;
    try {
      await fetch("https://maps.googleapis.com/maps/api/js");
    } catch {
      googleFailed = true;
    }
    return { q1, q2, q3, p1, p2, googleFailed };
  });
  assert.equal(served.counters.quota, 3);
  assert.equal(served.counters.apiProbe, 2);
  assert.equal(probeResults.q1.remaining, 9);
  assert.equal(probeResults.q2.remaining, 8);
  assert.equal(probeResults.q3.remaining, 7);
  assert.equal(probeResults.p1.hit, 1);
  assert.equal(probeResults.p2.hit, 2);
  assert.equal(probeResults.googleFailed, true);
  assert.equal(blockedGoogleRequests, 1);

  // Inspect Cache Storage contents: strictly static shell only.
  const cachedUrls = await page.evaluate(async () => {
    const names = await caches.keys();
    const entries = [];
    for (const name of names) {
      const cache = await caches.open(name);
      for (const req of await cache.keys()) entries.push({ name, url: req.url });
    }
    return { names, entries };
  });
  assert.deepEqual(cachedUrls.names, ["somewhere-shell-v1"]);
  const cachedPaths = cachedUrls.entries.map((e) => {
    const u = new URL(e.url);
    assert.equal(u.origin, new URL(prodUrl).origin);
    assert.equal(u.search, "", `Query string must not be cached: ${e.url}`);
    return u.pathname;
  });
  for (const required of [
    "/",
    "/coast.svg",
    "/manifest.webmanifest",
    "/icon.svg",
    "/icon-maskable.svg",
    ...expectedAssets,
  ]) {
    assert.ok(cachedPaths.includes(required), `Missing cached shell asset: ${required}`);
  }
  for (const forbidden of [
    "/sw.js",
    "/api/quota",
    "/api/cacheable-probe",
    "/.env",
    "/assets/synthetic.bin",
    "/assets/spa-fallback.js",
    "/assets/private-data.js",
  ]) {
    assert.ok(!cachedPaths.includes(forbidden), `Forbidden path cached: ${forbidden}`);
  }

  // Fill the optional cache, then simulate an incomplete deployment.
  await page.evaluate(async () => {
    for (let i = 0; i < 38; i++) await (await fetch("/assets/lazy-" + i + ".js")).text();
  });
  await page.waitForFunction(async () => {
    const cache = await caches.open("somewhere-shell-v1");
    return await cache.match("/assets/lazy-37.js") && !(await cache.match("/assets/lazy-0.js"));
  });
  served.counters.incomplete = true;
  await page.reload();
  assert.equal(await page.title(), "Incomplete");
  served.counters.unavailable = true;
  await page.reload();
  await page.waitForSelector("#menu");

  // Go offline and verify full static practice, hints, atlas, and query-lang fallback.
  await context.setOffline(true);
  await page.reload();
  await page.waitForSelector("#menu");
  assert.equal(await page.innerText("#menu h1"), "Op ontdekking");
  assert.ok(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );

  await page.setViewportSize({ width: 390, height: 844 });
  await page.click('a[href="#oefenen"]');
  await page.waitForSelector("#map svg");
  assert.ok(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  await page.click("#hints button");
  assert.match(await page.innerText("#hints span"), /vuurtoren/i);
  await page.click("#map svg");
  await page.click("#guess");
  assert.match(await page.innerText("#answer"), /km/);
  await page.click("#back");
  await page.waitForSelector("#menu");

  await page.click('a[href="#atlas"]');
  await page.waitForSelector(".travel-log li");
  assert.equal(await page.locator(".travel-log li").count(), 1);

  await page.goto(prodUrl + "?lang=en#oefenen");
  await page.waitForSelector('html[lang="en"] #map svg');
  const queryCached = await page.evaluate(async () => {
    const cache = await caches.open("somewhere-shell-v1");
    return (await cache.keys()).filter((req) => new URL(req.url).search !== "").length;
  });
  assert.equal(queryCached, 0);

  await context.setOffline(false);
  await page.close();
  console.log("Production PWA installability, safety, and offline practice OK");

  // Verify development server never registers SW and SW rejects dev caching.
  devServer = await createViteServer({
    mode: "demo",
    cacheDir: "node_modules/.vite-smoke-pwa-dev",
    server: { port: 0, strictPort: false, hmr: false },
  });
  await devServer.listen();
  const devUrl = devServer.resolvedUrls.local[0];
  allowedOrigins.add(new URL(devUrl).origin);

  const devPage = await context.newPage();
  devPage.setDefaultTimeout(5000);
  devPage.on("pageerror", (e) => errors.push(e.message));
  await devPage.goto(devUrl);
  await devPage.waitForSelector("#menu");

  const devState = await devPage.evaluate(async () => {
    await new Promise((r) => setTimeout(r, 200));
    const regs = await navigator.serviceWorker.getRegistrations();
    const cacheNames = await caches.keys();
    return { regs: regs.length, cacheNames };
  });
  assert.equal(devState.regs, 0);
  assert.deepEqual(devState.cacheNames, []);

  // Even manual registration against Vite dev HTML must abort install and cache nothing.
  const devGuard = await devPage.evaluate(async () => {
    try {
      const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      const worker = reg.installing ?? reg.waiting ?? reg.active;
      if (worker && worker.state !== "redundant") {
        await new Promise((resolve) => {
          worker.addEventListener("statechange", () => {
            if (worker.state === "redundant" || worker.state === "activated") resolve();
          });
        });
      }
      const active = Boolean(reg.active);
      await reg.unregister().catch(() => {});
      return { active, cacheNames: await caches.keys() };
    } catch {
      return { active: false, cacheNames: await caches.keys() };
    }
  });
  assert.equal(devGuard.active, false);
  assert.deepEqual(devGuard.cacheNames, []);
  await devPage.close();
  console.log("Development server isolation OK");

  assert.deepEqual(unexpectedRequests, []);
  assert.deepEqual(errors, []);
} finally {
  await context?.close();
  await devServer?.close();
  staticServer?.close();
  rmSync(tempDist, { recursive: true, force: true });
  rmSync(profileDir, { recursive: true, force: true });
}
