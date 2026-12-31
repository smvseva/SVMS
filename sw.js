/* SVMS Panchangam PWA Service Worker (v20)
 * Strategy:
 * - POST / non-GET requests: Always bypass cache (live Apps Script mutations)
 * - script.google.com / geocoding APIs: Network-First (live Sevas, Yajna, Admin, Cities)
 * - HTML navigation (index.html): Network-First with offline cache fallback
 * - Static assets & fonts: Stale-While-Revalidate for instant 0.1s launch
 */
const SVMS_CACHE_NAME = 'svms-panchangam-v20-2';
const SVMS_CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(SVMS_CACHE_NAME).then(function (cache) {
      return Promise.all(
        SVMS_CORE_ASSETS.map(function (url) {
          return cache.add(url).catch(function () {});
        })
      );
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(
        keys.map(function (k) {
          if (k !== SVMS_CACHE_NAME) return caches.delete(k);
        })
      );
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener('fetch', function (event) {
  const req = event.request;
  if (!req || req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  // 1. Live Google Apps Script & Geocoding APIs -> Always Network-First (never serve stale mutations)
  const isLiveApi =
    url.hostname.indexOf('script.google.com') !== -1 ||
    url.hostname.indexOf('script.googleusercontent.com') !== -1 ||
    url.hostname.indexOf('open-meteo.com') !== -1 ||
    url.hostname.indexOf('openstreetmap.org') !== -1;

  if (isLiveApi) {
    event.respondWith(
      fetch(req).catch(function () {
        return caches.match(req);
      })
    );
    return;
  }

  // 2. HTML page navigations -> Network-First so new deployments appear immediately, fallback to cache offline
  if (req.mode === 'navigate' || (req.headers.get('accept') || '').indexOf('text/html') !== -1) {
    event.respondWith(
      fetch(req).then(function (res) {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(SVMS_CACHE_NAME).then(function (cache) {
            cache.put(req, copy).catch(function () {});
          });
        }
        return res;
      }).catch(function () {
        return caches.match(req).then(function (cached) {
          return cached || caches.match('./index.html');
        });
      })
    );
    return;
  }

  // 3. Static assets, icons & Google Fonts -> Stale-While-Revalidate
  event.respondWith(
    caches.match(req).then(function (cached) {
      const networkFetch = fetch(req).then(function (res) {
        if (res && (res.ok || res.type === 'opaque')) {
          const copy = res.clone();
          caches.open(SVMS_CACHE_NAME).then(function (cache) {
            cache.put(req, copy).catch(function () {});
          });
        }
        return res;
      }).catch(function () {
        return cached;
      });
      return cached || networkFetch;
    })
  );
});
