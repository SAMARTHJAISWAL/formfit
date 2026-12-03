// Offline support: keep the page and its scripts in a versioned cache.
// The version and file list placeholders below are filled in by scripts/build.mjs.
const CACHE = "formfit-dbc9b0ddea3c";
const PRECACHE = ["./","app.js","crop.js","favicon.svg","icons.js","imaging.js","index.html","manifest.webmanifest","og.png","pdfpages.js","samples.js","style.css","theme.js","fit.js","jpeg.js","pdfwrite.js","plan.js","presets.js","fonts/bricolage-grotesque.woff2"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("formfit-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Cache first; anything fetched later (pdf.js, fonts) is kept for next time.
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        }),
    ),
  );
});
