/*
 * Offline support for the static app. vite.config.ts replaces the two
 * placeholders below at build time: VERSION is a content hash of the build and
 * PRECACHE is the app shell plus every static file it loads.
 *
 * Only same-origin GET requests are answered from the cache. GitHub API
 * traffic and every other cross-origin request go straight to the network, so
 * no repository data or request is ever stored.
 */
const VERSION = "__VERSION__";
const CACHE = `rfc-${VERSION}`;
// This identifier is replaced with a JSON array by the Vite build plugin.
/* global __PRECACHE__ */
const PRECACHE = __PRECACHE__;
const SHELL = PRECACHE[0];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      // "reload" bypasses the HTTP cache so the precache matches this build.
      cache.addAll(
        PRECACHE.map((url) => new Request(url, { cache: "reload" })),
      ),
    ),
  );
});

// The new worker waits until old tabs are closed, so an open scan is never
// interrupted by an update. On activation, older builds' caches are removed.
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("rfc-") && key !== CACHE)
            .map((key) => caches.delete(key)),
        ),
      ),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  event.respondWith(
    request.mode === "navigate"
      ? navigate(request)
      : cacheFirst(request, event),
  );
});

/** Pages come from the network when possible, and from the shell when offline. */
async function navigate(request) {
  try {
    return await fetch(request);
  } catch {
    const cache = await caches.open(CACHE);
    return (await cache.match(SHELL)) ?? Response.error();
  }
}

/** Static files are content-hashed, so a cached copy is always the right one. */
async function cacheFirst(request, event) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok && response.type === "basic")
    event.waitUntil(cache.put(request, response.clone()));
  return response;
}
