/*
 * Mission Caption Web — 최소 서비스워커.
 * 앱 셸(html/js/manifest/icon)만 캐시-우선으로 오프라인 설치 가능하게 한다.
 * Anthropic API 호출과 폰트는 절대 가로채지 않는다(항상 네트워크).
 */
const CACHE = "mission-caption-v2.5";
const SHELL = ["./", "./index.html", "./logic.js", "./manifest.json", "./icon.svg"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  // API·폰트·기타 외부 출처는 네트워크 그대로 (캐시·가로채기 금지)
  if (url.origin !== self.location.origin) return;
  if (e.request.method !== "GET") return;
  // 앱 셸: 캐시 우선, 없으면 네트워크 후 채움
  e.respondWith(
    caches.match(e.request).then((hit) =>
      hit ||
      fetch(e.request).then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy)).catch(() => {});
        return res;
      }).catch(() => hit)
    )
  );
});
