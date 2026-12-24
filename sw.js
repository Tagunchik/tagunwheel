/* Service worker TagunWheel.
   Номер версии подставляет tools/build.py из константы BUILD (src/sw.template.js -> sw.js): при каждом релизе меняется имя кеша,
   браузер ставит новый воркер и удаляет старый кеш.
   Страница: сначала сеть (чтобы всегда получать свежую версию), но не дольше NET_WAIT; при ошибке сети, ответе не 2xx или
   долгом ожидании отдаётся последняя хорошая копия из кеша. Ответы с ошибкой в кеш не попадают.
   Остальные файлы своего сайта (манифест, иконки): сначала кеш, в фоне обновление. */
const V = 'tw-0.47.101';
const CORE = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './apple-touch-icon.png'];
const NET_WAIT = 6000;
const good = x => x && x.ok && x.type === 'basic';

self.addEventListener('install', e => {
  /* каждый файл кладём отдельно: если одного нет на сервере, воркер всё равно устанавливается */
  e.waitUntil(caches.open(V)
    .then(c => Promise.all(CORE.map(u => c.add(u).catch(() => {}))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(k => Promise.all(k.filter(x => x !== V).map(x => caches.delete(x))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (u.origin !== location.origin) return;
  if (r.mode === 'navigate') {
    const net = fetch(r).then(x => {
      if (good(x)) {
        const cp = x.clone();
        caches.open(V).then(c => c.put('./index.html', cp)).catch(() => {});
      }
      return x;
    });
    const wait = new Promise(res => setTimeout(() => res(null), NET_WAIT));
    e.waitUntil(net.catch(() => {}));
    e.respondWith(Promise.race([net.catch(() => null), wait]).then(x => {
      if (good(x)) return x;
      return caches.match('./index.html').then(h => h || x || net.catch(() => new Response('Нет связи', { status: 503 })));
    }));
    return;
  }
  e.respondWith(caches.open(V).then(c => c.match(r).then(h => {
    const f = fetch(r).then(x => {
      if (good(x)) c.put(r, x.clone()).catch(() => {});
      return x;
    }).catch(() => null);
    return h || f.then(x => x || new Response('', { status: 504 }));
  })));
});
