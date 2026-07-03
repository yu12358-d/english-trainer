const CACHE = 'english-trainer-v2';

// 路径前缀：自动适配 GitHub Pages 子目录部署
const BASE = (() => {
  const sw = self.location.pathname;       // e.g. /english-trainer/sw.js
  return sw.substring(0, sw.lastIndexOf('/')) || '';
})();

const STATIC_ASSETS = [
  BASE + '/index.html',
  BASE + '/css/style.css',
  BASE + '/js/db.js',
  BASE + '/js/app.js',
  BASE + '/js/fetcher.js',
  BASE + '/js/listen.js',
  BASE + '/js/speak.js',
  BASE + '/js/reader.js',
  BASE + '/js/vocab.js',
  BASE + '/js/reminder.js',
  BASE + '/manifest.json'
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

// 拦截请求：缓存优先（静态资源）｜网络优先（外部 API）
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);

  // 外部 API/RSS 请求 → 网络优先，缓存降级
  if (url.hostname.includes('voanews') || url.hostname.includes('bbc') || url.hostname.includes('dictionaryapi')) {
    e.respondWith(
      fetch(e.request).catch(() => caches.match(e.request))
    );
    return;
  }

  // 同站静态资源 → 缓存优先
  if (url.origin === self.location.origin) {
    e.respondWith(
      caches.match(e.request).then(cached => cached || fetch(e.request))
    );
    return;
  }

  // 其他请求直接放行
  e.respondWith(fetch(e.request));
});

// 通知点击：跳转到应用首页
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const homeUrl = BASE || '/';
  e.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(clist => {
      if (clist.length > 0) {
        clist[0].focus();
      } else {
        clients.openWindow(homeUrl);
      }
    })
  );
});
