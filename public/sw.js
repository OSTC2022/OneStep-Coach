/* OneStep Coach — 설치용 최소 서비스 워커.
 * 인증·API·HTML 이동은 캐시하지 않고 항상 네트워크로 보낸다.
 * clients.claim 은 화면 이동 중 요청을 끊을 수 있어 사용하지 않는다.
 */
function mustUseNetwork(request) {
  if (request.mode === 'navigate') return true
  try {
    const url = new URL(request.url)
    if (url.pathname === '/auth' || url.pathname.startsWith('/auth/')) return true
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) return true
  } catch (_) {}
  return false
}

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
  const networkOnly = mustUseNetwork(event.request)
  // 이 워커는 응답을 캐시에 넣지 않는다. 인증·API·문서 요청은 특히 캐시를 보지 않는다.
  event.respondWith(
    (networkOnly ? fetch(event.request) : fetch(event.request)).catch(
      () =>
        new Response('네트워크에 연결할 수 없습니다.', {
          status: 503,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        }),
    ),
  )
})
