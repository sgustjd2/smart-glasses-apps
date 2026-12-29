// 앱 화면과 뉴스 제목을 주는 서버. 브라우저에서는 피드를 바로 읽을 수 없어 여기서 받는다.
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join, normalize, sep } from 'node:path'
import { isOurs } from '../../next-event/local/api.ts'
import type { News } from '../src/news.ts'
import { demoNews } from './demo.ts'
import { createFeed } from './feed.ts'

const DIST = join(import.meta.dirname, '..', 'dist')
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' }

export function createApp(news: () => News | Promise<News>, dist = DIST) {
  return createServer(async (req, res) => {
    const path = (req.url ?? '/').split('?')[0]
    if (!isOurs(req)) return res.writeHead(403).end()
    try {
      if (path === '/api/news' && req.method === 'GET') {
        const body = JSON.stringify(await news())
        return res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }).end(body)
      }
      if (path.startsWith('/api/')) return res.writeHead(404).end()
      const file = join(dist, normalize(decodeURIComponent(path)) === sep ? 'index.html' : normalize(decodeURIComponent(path)))
      if (!file.startsWith(dist + sep)) throw new Error('밖의 파일')
      const body = await readFile(file)
      res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' }).end(body)
    } catch (error) {
      console.error('요청 처리 실패', (error as NodeJS.ErrnoException).code ?? (error as Error).name)
      if (!res.headersSent) res.writeHead(path.startsWith('/api/') ? 502 : 404).end()
    }
  })
}

if (import.meta.main) {
  const demo = process.argv.includes('--demo')
  const port = Number(process.env.PORT ?? 5555)
  createApp(demo ? () => demoNews() : createFeed()).listen(port, '127.0.0.1', () => console.log(`오늘 뉴스 서버가 켜졌습니다: http://localhost:${port}${demo ? ' (가상 데이터)' : ''}`))
}
