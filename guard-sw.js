/* AI-Офис — общий service worker для PWA Guard и мобильного приложения (кэш + Web Push) */
'use strict';
const CACHE = 'ai-office-guard-pwa-v55';
const CORE = ['./pwa.html', './pwa.js', './jsqr.min.js', './guard.webmanifest', './icon-192.png', './icon-512.png', './apple-touch-icon.png', './favicon.ico', './mobile.html', './mobile.js', './mobile.webmanifest', './scrollbars.css', './vendor/liquid-glass.css', './liquid-glass-theme.css'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(CORE.map(function (u) { return new Request(u, { cache: 'reload' }); })).catch(function () {}); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.map(function (k) { return (k.indexOf('ai-office-guard-') === 0 && k !== CACHE) ? caches.delete(k) : null; }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.indexOf('/api/') === 0) return; // API — только сеть
  e.respondWith(
    fetch(req).then(function (resp) {
      if (resp && resp.ok) { try { const copy = resp.clone(); caches.open(CACHE).then(function (c) { c.put(req, copy); }); } catch (err) {} }
      return resp;
    }).catch(function () {
      return caches.match(req).then(function (hit) {
        if (hit) return hit;
        if (req.mode === 'navigate') {
          if (new URL(req.url).pathname.indexOf('/mobile') === 0) return caches.match('./mobile.html');
          return caches.match('./pwa.html');
        }
        return new Response('', { status: 504, statusText: 'Offline' });
      });
    })
  );
});

self.addEventListener('push', function (e) {
  let data = {};
  try { data = e.data ? e.data.json() : {}; } catch (err) { try { data = { body: e.data ? e.data.text() : '' }; } catch (e2) { data = {}; } }
  const title = data.title || 'AI-Офис';
  const opts = {
    body: data.body || '',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    tag: data.tag || 'ai-office',
    renotify: true,
    data: { url: data.url || '/mobile.html?tab=notifications' }
  };
  e.waitUntil(self.registration.showNotification(title, opts));
});
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  const target = (e.notification.data && e.notification.data.url) || '/mobile.html?tab=notifications';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
    for (const c of list) {
      try { if (new URL(c.url).pathname.indexOf('/mobile') === 0) { c.focus(); return; } } catch (err) { /* ignore */ }
    }
    return self.clients.openWindow(target);
  }));
});

















