// 내 컴퓨터에서 도는 서버. 앱 화면과 환율을 한 주소에서 준다. 인증키는 필요 없다.
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join, normalize, sep } from 'node:path'
import { demoFetch } from './demo.ts'
import { createRelay } from './relay.ts'

const DIST = join(import.meta.dirname, '..', 'dist')
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' }

export function createApp(relay: ReturnType<typeof createRelay>, dist = DIST) {
  return createServer(async (req, res) => {
    const url = req.url ?? '/'
    try {
      if (url.startsWith('/relay/')) {
        const answer = await relay(new Request(`http://relay${url.slice(6)}`, { method: req.method }))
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
  const port = Number(process.env.PORT ?? 5465)
  createApp(createRelay(demo ? demoFetch : undefined)).listen(port, '127.0.0.1', () => {
    console.log(`환율 보기 서버가 켜졌습니다: http://localhost:${port}${demo ? ' (가상 데이터)' : ''}`)
  })
}
