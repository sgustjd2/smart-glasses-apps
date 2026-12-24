// 앱이 부르는 주소. GET /lectures, GET /lectures/:id 두 가지뿐이다.
import { createHash, timingSafeEqual } from 'node:crypto'
import { createServer } from 'node:http'
import { convert } from '../src/convert.ts'
import type { ErrorCode } from '../src/protocol.ts'
import { type Notion, NotionError } from './notion.ts'

const STATUS: Record<ErrorCode, number> = {
  key: 401, token: 502, not_found: 404, busy: 503, too_big: 413, notion: 502, internal: 500,
}
const digest = (s: string) => createHash('sha256').update(s).digest()

export function createHttp(notion: Notion, appKey: string, log: (line: string) => void = console.error) {
  const expected = digest(`Bearer ${appKey}`)
  return createServer(async (req, res) => {
    // 쿠키가 아니라 연결 코드로 인증하므로 출처는 가리지 않는다. 포장한 앱의 출처는 문서에 없다.
    res.setHeader('access-control-allow-origin', '*')
    res.setHeader('cache-control', 'no-store')
    const send = (status: number, body: object) => {
      res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' }).end(JSON.stringify(body))
    }
    const fail = (code: ErrorCode) => send(STATUS[code], { error: code })
    try {
      if (req.method === 'OPTIONS') {
        res.writeHead(204, {
          'access-control-allow-methods': 'GET',
          'access-control-allow-headers': 'authorization',
          'access-control-max-age': '600',
        }).end()
        return
      }
      if (!timingSafeEqual(digest(req.headers.authorization ?? ''), expected)) return fail('key')
      if (req.method !== 'GET') return fail('not_found')
      if (req.url === '/lectures') return send(200, { lectures: await notion.list() })
      const id = req.url?.match(/^\/lectures\/([0-9a-f]{32})$/)?.[1]
      if (!id) return fail('not_found')
      const { title, blocks } = await notion.read(id)
      send(200, convert(title, blocks))
    } catch (error) {
      const code = error instanceof NotionError ? error.code : 'internal'
      // 제목, 본문, 페이지 ID가 섞이지 않게 종류만 남긴다.
      log(`요청 실패: ${code}`)
      fail(code)
    }
  })
}
