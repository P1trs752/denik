// Aplikace se spouští z mezipaměti, takže jede i bez signálu. Seznam a verzi doplňuje tools/release.py.
const VERSION = '95b1e85ade', FILES = ['./', 'foods.json', 'icons/192.png', 'icons/512.png', 'icons/apple.png', 'icons/maskable.png', 'js/account.js', 'js/backup.js', 'js/calc.js', 'js/charts.js', 'js/cloud.js', 'js/config.js', 'js/food.js', 'js/local.js', 'js/main.js', 'js/photos.js', 'js/plans.js', 'js/progress.js', 'js/store.js', 'js/sync.js', 'js/today.js', 'js/training.js', 'js/ui.js', 'manifest.webmanifest', 'products.json', 'style.css']
const SHELL = 'denik-' + VERSION, FONTS = 'denik-pisma'
self.addEventListener('install', e => e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES.map(f => new Request(f, {cache: 'reload'}))))))
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('denik-') && n !== SHELL && n !== FONTS).map(n => caches.delete(n)))).then(() => clients.claim())))
self.addEventListener('message', e => { if (e.data === 'obnovit') skipWaiting() })
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET') return
  if (u.origin === location.origin) e.respondWith(caches.open(SHELL).then(async c => await c.match(e.request.mode === 'navigate' ? './' : e.request, {ignoreSearch: true}) || fetch(e.request)))
  else if (/^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)) e.respondWith(caches.open(FONTS).then(async c => { const hit = await c.match(e.request); if (hit) return hit; const r = await fetch(e.request); if (r.ok) c.put(e.request, r.clone()); return r }))
})
