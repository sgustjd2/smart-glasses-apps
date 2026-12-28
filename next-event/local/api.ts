// 일정을 주고, 캘린더 주소를 받는다. 주소는 다시 내보내지 않는다.
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { createSource } from './source.ts'

const BODY_MAX = 4000

/** 다른 웹사이트가 이 서버의 내용을 읽거나 바꾸지 못하게 한다 */
export function isOurs(req: IncomingMessage): boolean {
  const host = req.headers.host ?? ''
  const name = host.replace(/:\d+$/, '')
  const known = name === 'localhost' || name === '127.0.0.1' || name.endsWith('.ts.net') || /^(?:10|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.[\d.]+$/.test(name)
  const { origin } = req.headers
  return known && (!origin || (URL.canParse(origin) && new URL(origin).host === host))
}

async function readBody(req: IncomingMessage): Promise<string | null> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    // 중간에 그만 읽으면 거절한다는 답이 가기 전에 연결이 끊긴다.
    if (size <= BODY_MAX) chunks.push(chunk)
  }
  return size > BODY_MAX ? null : Buffer.concat(chunks).toString('utf8')
}

export function createApi(source: ReturnType<typeof createSource>) {
  return async (req: IncomingMessage, res: ServerResponse) => {
    const send = (status: number, body: object) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }).end(JSON.stringify(body)) }
    if (!isOurs(req)) return send(403, { error: '허용하지 않은 접속' })
    const url = new URL(req.url ?? '/', 'http://x')
    const route = `${req.method} ${url.pathname}`
    if (route === 'GET /api/events') return send(200, await source.agenda(url.searchParams.has('fresh')))
    if (route === 'PUT /api/calendar') {
      const text = await readBody(req)
      if (text === null) return send(413, { error: '주소가 너무 깁니다' })
      const error = await source.connect(text)
      return send(error ? 400 : 200, { error })
    }
    if (route === 'DELETE /api/calendar') { source.disconnect(); return send(200, {}) }
    send(404, { error: '없는 주소' })
  }
}
