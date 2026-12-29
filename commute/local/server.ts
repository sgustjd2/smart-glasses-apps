// 내 컴퓨터에서 도는 서버. 화면과 지하철·버스 정보를 한 주소에서 준다. 인증키는 이 컴퓨터에만 있다.
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join, normalize, sep } from 'node:path'
import { demoFetch as demoBus } from '../../bus-arrival/local/demo.ts'
import { createRelay as busRelay } from '../../bus-arrival/local/relay.ts'
import { demoFetch as demoSubway } from '../../subway-arrival/local/demo.ts'
import { createRelay as subwayRelay } from '../../subway-arrival/local/relay.ts'

const DIST = join(import.meta.dirname, '..', 'dist')
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' }

type Relay = (request: Request, key: string) => Promise<Response>
/** 켠 뒤에 키를 넣을 수 있어, 물을 때마다 읽는다. 하나만 있어도 그쪽은 나온다 */
export type Keys = { subway?: string; bus?: string }

export function createApp(relays: { subway: Relay; bus: Relay }, keys: Keys, dist = DIST) {
  return createServer(async (req, res) => {
    const url = req.url ?? '/'
    try {
      const [, side, rest] = url.match(/^\/(subway|bus)(\/.*)$/) ?? []
      if (side === 'subway' || side === 'bus') {
        const key = keys[side]
        if (!key) return res.writeHead(503, { 'Content-Type': 'application/json' }).end('{"error":"nokey"}')
        const answer = await relays[side](new Request(`http://relay${rest}`, { method: req.method }), key)
        res.writeHead(answer.status, Object.fromEntries(answer.headers))
        return res.end(await answer.text())
      }
      const path = normalize(decodeURIComponent(url.split('?')[0]))
      const file = join(dist, path === sep ? 'index.html' : path)
      if (!file.startsWith(dist + sep)) throw new Error('밖의 파일')
      const body = await readFile(file)
      res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' }).end(body)
    } catch {
      res.writeHead(404).end()
    }
  })
}

if (import.meta.main) {
  const demo = process.argv.includes('--demo')
  const port = Number(process.env.PORT ?? 5565)
  const keys: Keys = demo ? { subway: 'demo', bus: 'demo' } : { subway: process.env.SEOUL_SUBWAY_KEY, bus: process.env.SEOUL_BUS_KEY }
  if (!keys.subway && !keys.bus) {
    console.error('인증키가 없습니다. SEOUL_SUBWAY_KEY나 SEOUL_BUS_KEY를 넣거나, 가상 데이터로 보려면 --demo를 붙이세요.')
    process.exit(1)
  }
  createApp({ subway: subwayRelay(demo ? demoSubway : undefined), bus: busRelay(demo ? demoBus : undefined) }, keys).listen(port, '127.0.0.1', () => {
    console.log(`출근길 서버가 켜졌습니다: http://localhost:${port}${demo ? ' (가상 데이터)' : ''}`)
  })
}
