/* LearnHub service worker — makes the app installable and usable offline.
 *
 * - App files (HTML, CSS, JS): network first, so a new deploy shows up right
 *   away; the cached copy is used when there is no connection.
 * - Highlight.js, icons, fonts and your photos: cache first (they never change).
 * - Your words and articles (GET /api/vocab, /api/articles…): network first,
 *   with the last copy kept so you can read them offline.
 * - Saving, translating and the quiz always need the network.
 *
 * Bump VERSION when you change this file to clear old caches.
 */
const VERSION = "v8";
const SHELL = `learnhub-shell-${VERSION}`;
const ASSETS = `learnhub-assets-${VERSION}`;
const DATA = `learnhub-data-${VERSION}`;

const PRECACHE = [
  "/",
  "/static/app.js",
  "/static/styles.css",
  "/static/editor.bundle.js",
  "/static/vendor/highlight.min.js",
  "/static/vendor/github-dark.min.css",
  "/static/icon-180.png",
  "/static/icon-192.png",
  "/static/icon-512.png",
  "/manifest.webmanifest",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(SHELL).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keep = [SHELL, ASSETS, DATA];
    for (const key of await caches.keys()) if (!keep.includes(key)) await caches.delete(key);
    await self.clients.claim();
  })());
});

const OFFLINE = () => new Response(JSON.stringify({ detail: "You're offline. This needs a connection." }), {
  status: 503, headers: { "Content-Type": "application/json" },
});

async function networkFirst(request, cacheName, fallback) {
  const cache = await caches.open(cacheName);
  try {
    const res = await fetch(request);
    if (res.ok) cache.put(request, res.clone());
    return res;
  } catch {
    return (await cache.match(request, { ignoreSearch: false })) || (fallback ? fallback() : Response.error());
  }
}

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok || res.type === "opaque") cache.put(request, res.clone());
  return res;
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return; // saves, uploads, login: straight to the network
  const url = new URL(req.url);

  // Google Fonts
  if (url.origin === "https://fonts.googleapis.com" || url.origin === "https://fonts.gstatic.com") {
    event.respondWith(cacheFirst(req, ASSETS));
    return;
  }
  if (url.origin !== self.location.origin) return;

  // Pages: always serve the app shell (the app uses #/ routes)
  if (req.mode === "navigate") {
    event.respondWith(networkFirst(new Request("/"), SHELL, () => caches.match("/")));
    return;
  }
  if (url.pathname.startsWith("/uploads/") || url.pathname.startsWith("/static/vendor/") || url.pathname.startsWith("/static/katex/") || /\/icon-\d+\.png$/.test(url.pathname)) {
    event.respondWith(cacheFirst(req, ASSETS));
    return;
  }
  if (url.pathname.startsWith("/static/") || url.pathname === "/manifest.webmanifest") {
    event.respondWith(networkFirst(req, SHELL));
    return;
  }
  // Readable offline: vocabulary and articles. Everything else in /api needs the network.
  if (url.pathname === "/api/vocab" || url.pathname.startsWith("/api/articles")) {
    event.respondWith(networkFirst(req, DATA, OFFLINE));
    return;
  }
  if (url.pathname.startsWith("/api/")) {
    event.respondWith(fetch(req).catch(OFFLINE));
  }
});
