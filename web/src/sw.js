// The service worker: a script the browser keeps, so the app can open with no network.
// It keeps only the app itself. API answers, the score and the live connection never pass
// through its cache, so it cannot show an old score or keep anything about a logged-in fan.

// `npm run build` fills these in (see vite.config.ts). A new build has other file names, so this
// script changes too, and that is how the browser knows there is a new version to fetch.
const PAGE = __PAGE__;
const FILES = __FILES__;
const CACHE = 'app-' + __VERSION__;

// Fetches every file before it counts as installed. If one fails, the old version stays.
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)));
});

// A new version waits until every tab with the old one is closed, so the old files are safe to
// delete here. claim() makes this work for the page that is open on the very first visit.
self.addEventListener('activate', (event) => {
  event.waitUntil(deleteOldVersions().then(() => clients.claim()));
});

async function deleteOldVersions() {
  const names = await caches.keys();
  await Promise.all(names.filter((name) => name !== CACHE).map((name) => caches.delete(name)));
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const { origin, pathname } = new URL(request.url);
  if (origin !== self.location.origin) return;

  if (request.mode === 'navigate' && pathname === '/') {
    // The page always comes from the server if it can, so a fan online never opens an old version.
    event.respondWith(fetch(request).catch(() => savedPage()));
  } else if (FILES.includes(pathname)) {
    // A file's name changes when its content does, so the kept copy is never out of date.
    event.respondWith(caches.match(pathname).then((kept) => kept ?? fetch(request)));
  }
  // Anything else, such as /api, is left alone: the browser fetches it as if we were not here.
});

function savedPage() {
  return new Response(PAGE, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
