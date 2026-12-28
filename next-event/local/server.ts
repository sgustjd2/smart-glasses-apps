// 내 컴퓨터에서 도는 서버. 앱 화면과 내 일정을 준다.
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { homedir } from 'node:os'
import { extname, join, normalize } from 'node:path'
import { createApi, isOurs } from './api.ts'
import { demoIcs } from './demo.ts'
import { createSource } from './source.ts'

const DIST = join(import.meta.dirname, '..', 'dist')
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' }

export function createApp(api: ReturnType<typeof createApi>, dist = DIST) {
  return createServer(async (req, res) => {
    const url = req.url ?? '/'
    if (url.startsWith('/api/')) return api(req, res).catch((error) => { console.error('요청 처리 실패', error.code ?? error.name); res.headersSent || res.writeHead(500).end() })
    if (!isOurs(req)) return res.writeHead(403).end()
    try {
      const path = normalize(decodeURIComponent(url.split('?')[0]))
      const file = join(dist, path === '/' ? 'index.html' : path)
      const body = await readFile(file)
      res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' }).end(body)
    } catch {
      res.writeHead(404).end()
    }
  })
}

if (import.meta.main) {
  const port = Number(process.env.PORT ?? 5425)
  const demo = process.argv.includes('--demo')
  const file = process.env.CALENDAR_FILE ?? join(homedir(), '.even-g2', demo ? 'calendar-demo.txt' : 'calendar-url.txt')
  const source = createSource(demo
    ? { file, fixed: 'https://demo.invalid/', read: async () => demoIcs() }
    : { file, fixed: process.env.CALENDAR_ICS_URL })
  createApp(createApi(source)).listen(port, '127.0.0.1', () => {
    console.log(`다음 일정 서버가 켜졌습니다: http://localhost:${port}${demo ? ' (가상 일정)' : ''}`)
  })
}
