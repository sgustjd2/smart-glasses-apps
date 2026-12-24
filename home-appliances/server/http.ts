// 앱이 부르는 주소. GET /appliances, POST /appliances/:id/power 두 가지뿐이다.
import { createHash, timingSafeEqual } from 'node:crypto'
import { createServer, type IncomingMessage } from 'node:http'
import type { Service } from './service.ts'

const MAX_BODY = 1_000
const digest = (s: string) => createHash('sha256').update(s).digest()

async function readAction(req: IncomingMessage): Promise<'on' | 'off' | null> {
  let body = ''
  for await (const chunk of req) {
    if (body.length <= MAX_BODY) body += chunk
  }
  if (body.length > MAX_BODY) return null
  try {
    const action = JSON.parse(body)?.action
    return action === 'on' || action === 'off' ? action : null
  } catch {
    return null
  }
}

export function createHttp(service: Service, appKey: string) {
  const expected = digest(`Bearer ${appKey}`)
  return createServer(async (req, res) => {
    // 쿠키가 아니라 비밀값으로 인증하므로 출처는 가리지 않는다. 포장한 앱의 출처는 문서에 없다.
    res.setHeader('access-control-allow-origin', '*')
    res.setHeader('cache-control', 'no-store')
    const send = (status: number, body: object) => {
      res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' }).end(JSON.stringify(body))
    }
    try {
      if (req.method === 'OPTIONS') {
        res.writeHead(204, {
          'access-control-allow-methods': 'GET, POST',
          'access-control-allow-headers': 'authorization, content-type',
          'access-control-max-age': '600',
        }).end()
        return
      }
      if (!timingSafeEqual(digest(req.headers.authorization ?? ''), expected)) return send(401, { error: 'unauthorized' })
      if (req.method === 'GET' && req.url === '/appliances') return send(200, await service.list())
      const id = req.method === 'POST' && req.url?.match(/^\/appliances\/([0-9a-f]+)\/power$/)?.[1]
      if (!id) return send(404, { error: 'not found' })
      const action = await readAction(req)
      if (!action) return send(400, { error: 'action must be "on" or "off"' })
      send(200, await service.control(id, action))
    } catch (error) {
      // 요청 내용이나 가전 정보가 섞이지 않게 종류만 남긴다.
      console.error('요청 처리 실패:', error instanceof Error ? error.name : 'unknown')
      if (!res.headersSent) send(500, { error: 'internal' })
    }
  })
}
