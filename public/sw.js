// Static-shell service worker for production practice builds.
// Never caches Google services, API endpoints, secrets, personal data, or dev servers.

const CACHE_NAME = "somewhere-shell-v1";
const CACHE_PREFIX = "somewhere-shell-";
const MAX_ASSET_ENTRIES = 32;

const STATIC_ROOT_FILES = new Map([
  ["/coast.svg", /^image\/svg\+xml\b/i],
  ["/manifest.webmanifest", /^application\/(?:manifest\+)?json\b/i],
  ["/icon.svg", /^image\/svg\+xml\b/i],
  ["/icon-maskable.svg", /^image\/svg\+xml\b/i],
]);

const HASHED_ASSET_PATTERN = /^\/assets\/[A-Za-z0-9._-]+\.(js|css|svg)$/;
const HTML_ASSET_PATTERN =
  /(?:src|href)=["'](\/assets\/[A-Za-z0-9._-]+\.(?:js|css|svg))["']/g;

const EXTENSION_MIME = {
  js: /^(?:text|application)\/javascript\b/i,
  css: /^text\/css\b/i,
  svg: /^image\/svg\+xml\b/i,
};

function isAllowedOrigin(url) {
  if (url.origin !== self.location.origin) return false;
  return (
    url.protocol === "https:" ||
    (url.protocol === "http:" &&
      (url.hostname === "127.0.0.1" || url.hostname === "localhost"))
  );
}

function isDevHtml(html) {
  return /\/@vite\/client|["']\/src\/(?:main\.ts|style\.css)["']/.test(html);
}

function extractShellAssets(html) {
  const assets = new Set();
  for (const match of html.matchAll(HTML_ASSET_PATTERN)) {
    assets.add(match[1]);
  }
  return [...assets];
}

function assetMimePattern(pathname) {
  if (/^\/assets\/countries-50m-[A-Za-z0-9_-]+\.json$/.test(pathname)) return /^application\/json\b/i;
  const match = HASHED_ASSET_PATTERN.exec(pathname);
  return match ? EXTENSION_MIME[match[1]] : null;
}

function isCacheableResponse(response, mimePattern) {
  if (
    !response ||
    response.status !== 200 ||
    response.type !== "basic" ||
    response.redirected
  ) {
    return false;
  }
  const cacheControl = response.headers.get("cache-control") ?? "";
  if (/\b(?:no-store|private)\b/i.test(cacheControl)) return false;
  if (response.headers.has("set-cookie")) return false;
  const vary = response.headers.get("vary") ?? "";
  if (/\b(?:authorization|cookie)\b/i.test(vary)) return false;
  const contentType = response.headers.get("content-type") ?? "";
  return mimePattern.test(contentType);
}

async function fetchShellAsset(pathname, mimePattern, init) {
  const response = await fetch(pathname, {
    credentials: "same-origin",
    redirect: "error",
    ...init,
  });
  if (!isCacheableResponse(response, mimePattern)) return null;
  return response;
}

// Serialise shell updates and pruning. Never evict the dependencies of the
// last complete release while staging its replacement.
let pending = Promise.resolve();
function enqueue(work) {
  const operation = pending.then(work);
  pending = operation.catch(() => {});
  return operation;
}

async function pruneAssetCache(cache) {
  const root = await cache.match("/");
  if (!root) return;
  const keepPaths = new Set(extractShellAssets(await root.text()));
  const requests = await cache.keys();
  const assets = requests.filter((req) => {
    const path = new URL(req.url).pathname;
    return assetMimePattern(path) && !keepPaths.has(path);
  });
  const excess = assets.length - MAX_ASSET_ENTRIES;
  if (excess > 0) {
    await Promise.all(assets.slice(0, excess).map((req) => cache.delete(req)));
  }
}

async function precacheShell() {
  const rootResponse = await fetchShellAsset("/", /^text\/html\b/i, {
    cache: "reload",
  });
  if (!rootResponse) throw new Error("Root shell is not cacheable");

  const html = await rootResponse.clone().text();
  if (isDevHtml(html)) throw new Error("Refusing to cache development shell");

  const discoveredAssets = extractShellAssets(html);
  if (!discoveredAssets.some((path) => path.endsWith(".js"))) {
    throw new Error("Production shell assets were not found");
  }

  const cache = await caches.open(CACHE_NAME);


  const entries = [
    ...STATIC_ROOT_FILES.entries(),
    ...discoveredAssets.map((path) => [path, assetMimePattern(path)]),
  ];

  await Promise.all(
    entries.map(async ([path, mimePattern]) => {
      if (!mimePattern) return;
      const response = await fetchShellAsset(path, mimePattern, {
        cache: "reload",
      });
      if (!response) throw new Error(`Shell asset is not cacheable: ${path}`);
      await cache.put(path, response);
    }),
  );
  await cache.put("/", rootResponse);
  await pruneAssetCache(cache);
}

async function handleNavigation(event, url) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const response = await fetch(event.request, { signal: AbortSignal.timeout(8000) });
    if (response.status >= 500) return (await cache.match("/")) ?? response;
    if (isCacheableResponse(response, /^text\/html\b/i)) {
      const html = await response.clone().text();
      if (isDevHtml(html)) {
        event.waitUntil(caches.delete(CACHE_NAME));
        return response;
      }
      const shellAssets = extractShellAssets(html);
      if (!url.search && shellAssets.some((path) => path.endsWith(".js"))) {
        const next = response.clone();
        event.waitUntil(enqueue(async () => {
          await Promise.all(shellAssets.map(async path => {
            if (await cache.match(path)) return;
            const asset = await fetchShellAsset(path, assetMimePattern(path));
            if (!asset) throw Error("Incomplete release");
            await cache.put(path, asset);
          }));
          await cache.put("/", next);
          await pruneAssetCache(cache);
        }).catch(() => {}));
      }
    }
    return response;
  } catch {
    const cached = await cache.match("/");
    if (cached) return cached;
    throw new Error("Offline and shell unavailable");
  }
}

async function handleStaticRoot(event, pathname, mimePattern) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const response = await fetch(event.request);
    if (isCacheableResponse(response, mimePattern)) {
      await cache.put(pathname, response.clone());
    }
    return response;
  } catch {
    const cached = await cache.match(pathname);
    if (cached) return cached;
    throw new Error("Offline and static file unavailable");
  }
}

async function handleHashedAsset(event, pathname, mimePattern) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(pathname);
  if (cached) return cached;

  const response = await fetch(event.request);
  if (isCacheableResponse(response, mimePattern)) {
    const copy = response.clone();
    event.waitUntil(enqueue(async () => {
      await cache.put(pathname, copy);
      await pruneAssetCache(cache);
    }).catch(() => {}));
  }
  return response;
}

self.addEventListener("install", (event) => {
  event.waitUntil(precacheShell().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  if (request.headers.has("authorization") || request.headers.has("range")) {
    return;
  }

  const url = new URL(request.url);
  if (!isAllowedOrigin(url)) return;

  if (request.mode === "navigate") {
    if (url.pathname === "/" || url.pathname === "/index.html") {
      event.respondWith(handleNavigation(event, url));
    }
    return;
  }

  if (url.search) return;

  const rootMime = STATIC_ROOT_FILES.get(url.pathname);
  if (rootMime) {
    event.respondWith(handleStaticRoot(event, url.pathname, rootMime));
    return;
  }

  const assetMime = assetMimePattern(url.pathname);
  if (assetMime) {
    event.respondWith(handleHashedAsset(event, url.pathname, assetMime));
  }
});
