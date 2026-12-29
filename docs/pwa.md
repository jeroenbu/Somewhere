# Installable PWA for static practice

Somewhere can be installed as a Progressive Web App from a production static build (`dist/` served over HTTPS, or `127.0.0.1` for local verification). The PWA layer supports offline solo practice, language switching and viewing the local atlas without adding external dependencies or caching sensitive data.

## Files

- [manifest.webmanifest](../public/manifest.webmanifest): Web App Manifest (`id: "/"`, `start_url: "/"`, `scope: "/"`, `display: "standalone"`, `theme_color: "#134844"`, `background_color: "#faf3e3"`).
- [icon.svg](../public/icon.svg): Original scalable `any` icon derived from [favicon.svg](../favicon.svg).
- [icon-maskable.svg](../public/icon-maskable.svg): Original scalable `maskable` icon with a full-bleed `#134844` background and the foreground pin scaled inside the 80% maskable safe zone.
- [sw.js](../public/sw.js): Static-shell service worker copied verbatim to `dist/sw.js`.
- [pwa.smoke.mjs](../tests/browser/pwa.smoke.mjs): Browser smoke test covering manifest validity, installability, offline practice, caching boundaries and development-server isolation.

## Caching scope and safety

The service worker operates with a strict same-origin `GET` allowlist:

- **Root HTML shell** (`/` and `/index.html` navigations): Network-first with fallback to the cached `/` shell on disconnection, a server error or an eight-second timeout. Additional learning, area and group modules may require a connection the first time they are opened. Only clean production HTML responses (no query string, `200`, `basic`, `text/html`, no `no-store`/`private`, no `Vary: Authorization`/`Cookie`) are stored under `/`. Hash routes (`#oefenen`, `#atlas`, `#`) and query-string URLs such as `/?lang=en` fall back to `/` offline without persisting query parameters in Cache Storage.
- **Static root files** (`/coast.svg`, `/manifest.webmanifest`, `/icon.svg`, `/icon-maskable.svg`): Network-first with cache fallback and MIME verification.
- **Atlas detail** uses a versioned `/assets/countries-50m-<hash>.json` file, cached on demand within the same optional asset limit. Other JSON responses stay out of the cache.
- **Hashed shell bundles** (`/assets/*.js`, `/assets/*.css`, `/assets/*.svg` without query strings): Discovered from the built root HTML during `install` so the very first visit is offline-ready, served cache-first afterward, validated by MIME type, and bounded to 32 optional cached asset entries in addition to the current shell.

Everything outside this allowlist bypasses the service worker completely:

- **No Google requests**: All cross-origin requests (Google Maps, Street View, external reference links, remote signalling) are ignored.
- **No APIs or non-GET traffic**: `/api/quota`, pairing services and all `POST`/`PUT`/`DELETE` requests are never intercepted or cached.
- **No secrets or credentials**: Production builds exclude `.env*` keys (see [architecture.md](./architecture.md)). Requests carrying `Authorization` or `Range` headers, dotfiles, query-string asset URLs, and responses with `Cache-Control: no-store`/`private`, `Set-Cookie` or `Vary: Authorization`/`Cookie` are never cached.
- **No personal data**: Atlas visits, notes, saved lists and start history stay in browser `localStorage` on the player's device and are never stored in Cache Storage. Large `/assets/*.bin` geographic packs are also excluded from the shell cache.
- **No development caching**: The application registers `/sw.js` only when `import.meta.env.PROD` is true. As a second guard, [sw.js](../public/sw.js) inspects root HTML for Vite development markers (`/@vite/client`, `/src/main.ts`, `/src/style.css`), refuses installation against a development server, and clears its shell cache if a development server later answers on the same origin.

## Integration

Add the manifest link and theme colour in `index.html` `<head>`:

```html
<meta name="theme-color" content="#134844" />
<link rel="manifest" href="/manifest.webmanifest" />
```

Register the service worker in `src/main.ts` for production builds only:

```ts
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  const register = () => {
    void navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .catch(() => {});
  };
  if (document.readyState === "complete") register();
  else window.addEventListener("load", register, { once: true });
}
```

## Try the installable app locally

Run `npm run build` and then `npx vite preview`. Open the printed local URL in Edge or Chrome and choose **Install Somewhere** from the address bar or browser menu. Visit the learning tabs while online to cache their optional assets. The practice app and the development server use different origins, so their saved data is separate. Use Settings to transfer a backup between them.

## Hosting and verification

- Serve `dist/` over HTTPS at the origin root (`/`). Serve `/manifest.webmanifest` as `application/manifest+json` and `/sw.js` as `text/javascript` with `Cache-Control: no-cache` (or short validation) so updates reach installed clients promptly.
- Both icons are scalable SVGs, which pass Chromium/Edge installability with zero errors. If iOS Home Screen (`apple-touch-icon`) or raster-only platforms are targeted later, PNG icons can be exported from [icon.svg](../public/icon.svg) and [icon-maskable.svg](../public/icon-maskable.svg).
- Run `node tests/browser/pwa.smoke.mjs` after building or integrating to verify manifest parsing, Edge installability, offline practice and atlas playback, API/secret/Google exclusion, and zero caching on the local development server.

## Release order

Publish hashed assets before switching the root page. Keep the previous release's assets available for open tabs. The worker stores a new root only after its referenced files are available. Cache cleanup protects the active shell. Serve this static build on a dedicated origin without personalising the root HTML.

Street View games remain visible so players can explore setup and create challenges for friends running locally. Playing those challenges and the daily location requires a local Maps key. Practice and saved visits remain available without one.
