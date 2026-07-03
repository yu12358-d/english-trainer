const CACHE = 'english-trainer-v1';
const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/css/style.css',
  '/js/db.js',
  '/js/app.js',
  '/js/fetcher.js',
  '/js/listen.js',
  '/js/speak.js',
  '/js/reader.js',
  '/js/vocab.js',
  '/js/reminder.js',
  '/manifest.json'
];

// 安装：预缓存静态资源
self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE).then(cache => cache.addAll(STATIC_ASSETS))
  );
  self.skipWaiting();
});

// 激活：清理旧缓存
self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// 拦截请求：缓存优先（静态资源）｜网络优先（RSS 内容）
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);

  // RSS/API 请求 → 网络优先
  if (url.hostname.includes('voanews') || url.hostname.includes('bbc') || url.hostname.includes('dictionaryapi')) {
    e.respondWith(
      fetch(e.request).catch(() => caches.match(e.request))
    );
    return;
  }

  // 静态资源 → 缓存优先
  e.respondWith(
    caches.match(e.request).then(cached => cached || fetch(e.request))
  );
});

// 通知点击
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(clist => {
      if (clist.length > 0) {
        clist[0].focus();
      } else {
        clients.openWindow('/');
      }
    })
  );
});
