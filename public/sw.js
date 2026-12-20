/* OneStep Coach — 설치용 최소 서비스 워커.
 * HTML / API / RSC 요청은 캐시하지 않고 네트워크로만 통과한다.
 * clients.claim 은 화면 이동 중 요청을 끊을 수 있어 사용하지 않는다.
 */
self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting())
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      try {
        const keys = await caches.keys()
        await Promise.all(keys.map((key) => caches.delete(key)))
      } catch (_) {}
    })(),
  )
})

self.addEventListener('fetch', (event) => {
  event.respondWith(
    fetch(event.request).catch(
      () =>
        new Response('네트워크에 연결할 수 없습니다.', {
          status: 503,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        }),
    ),
  )
})
