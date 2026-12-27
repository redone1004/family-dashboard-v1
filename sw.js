/*
 * 서비스 워커: 항상 네트워크를 먼저 쓰고, 연결이 안 될 때만 저장해 둔 파일을 씁니다.
 * 앱 화면을 이루는 정적 파일만 저장합니다. Firestore 요청(가족 데이터)은 건드리지 않습니다.
 * 파일을 새로 추가하면 SHELL에 넣고 VERSION을 올리세요.
 */
const PREFIX = 'family-';
const VERSION = `${PREFIX}v1`;

const SHELL = [
  './', 'manifest.webmanifest',
  'css/tokens.css', 'css/base.css', 'css/components.css', 'css/screens.css',
  'js/icons.js', 'js/mascots.js', 'js/config.js', 'js/db.js', 'js/store.js', 'js/components.js', 'js/pwa.js',
  'js/screens/list.js', 'js/screens/new.js', 'js/screens/detail.js', 'js/screens/report.js', 'js/screens/done.js',
  'js/screens/mine.js', 'js/screens/alerts.js', 'js/screens/me.js', 'js/screens/role.js', 'js/app.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
];

/* 다른 주소는 이 목록(Firebase 코드, 글꼴)만 저장 */
const LIBRARIES = [
  'https://www.gstatic.com/firebasejs/',
  'https://fonts.googleapis.com/',
  'https://fonts.gstatic.com/',
  'https://cdn.jsdelivr.net/gh/orioncactus/pretendard',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION)
    .then((cache) => cache.addAll(SHELL.map((url) => new Request(url, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const own = request.url.startsWith(self.registration.scope);
  if (!own && !LIBRARIES.some((prefix) => request.url.startsWith(prefix))) return;
  event.respondWith(networkFirst(request, own));
});

async function networkFirst(request, own) {
  const cache = await caches.open(VERSION);
  try {
    /* 내 파일은 브라우저 HTTP 캐시도 서버에 다시 확인 */
    const response = await fetch(request, own ? { cache: 'no-cache' } : undefined);
    if (response.ok || response.type === 'opaque') cache.put(request, response.clone()).catch(() => {});
    return response;
  } catch (error) {
    const saved = await cache.match(request)
      || (request.mode === 'navigate' ? await cache.match('./') : undefined);
    if (saved) return saved;
    throw error;
  }
}
