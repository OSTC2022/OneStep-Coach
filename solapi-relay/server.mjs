// Solapi 고정 IP 중계 서버
// Vercel → 이 서버(고정 egress IP) → api.solapi.com
// 허용 경로만 전달하고, RELAY_SECRET 헤더가 없으면 거절한다.
import http from 'node:http'

const SECRET = process.env.RELAY_SECRET?.trim()
const PORT = Number(process.env.PORT) || 8080
const SOLAPI_ORIGIN = 'https://api.solapi.com'

const ROUTES = [
  { method: 'POST', pattern: /^\/solapi\/messages\/v4\/send$/ },
  { method: 'GET', pattern: /^\/solapi\/kakao\/v2\/templates\/[^/]+$/ },
]

function send(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' })
  res.end(typeof body === 'string' ? body : JSON.stringify(body))
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    req.on('data', (chunk) => chunks.push(chunk))
    req.on('end', () => resolve(Buffer.concat(chunks)))
    req.on('error', reject)
  })
}

const server = http.createServer(async (req, res) => {
  try {
    const path = new URL(req.url ?? '/', 'http://relay').pathname

    if (path === '/health') return send(res, 200, { ok: true })

    if (!SECRET || req.headers['x-relay-secret'] !== SECRET) {
      return send(res, 401, { errorMessage: 'unauthorized' })
    }

    const route = ROUTES.find((r) => r.method === req.method && r.pattern.test(path))
    if (!route) return send(res, 404, { errorMessage: 'not found' })

    const authorization = req.headers.authorization
    if (!authorization) return send(res, 401, { errorMessage: 'missing authorization' })

    const body = req.method === 'GET' ? undefined : await readBody(req)
    const upstream = await fetch(`${SOLAPI_ORIGIN}${path.replace(/^\/solapi/, '')}`, {
      method: req.method,
      headers: {
        Authorization: authorization,
        'Content-Type': 'application/json',
      },
      body,
    })
    const text = await upstream.text()
    send(res, upstream.status, text)
  } catch (error) {
    console.error('[solapi-relay]', error)
    send(res, 502, { errorMessage: 'relay error' })
  }
})

server.listen(PORT, () => {
  console.log(`solapi relay listening on ${PORT}`)
})
