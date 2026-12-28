// 내 컴퓨터에서 도는 서버. 앱 화면과 작업 상태를 한 주소에서 준다.
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join, normalize, sep } from 'node:path'
import { createApi, createBoard, isOurs, watch } from './api.ts'
import { demoRun } from './demo.ts'

const DIST = join(import.meta.dirname, '..', 'dist')
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' }

export function createApp(api: ReturnType<typeof createApi>, dist = DIST) {
  return createServer(async (req, res) => {
    const url = req.url ?? '/'
    if (url.startsWith('/api/')) return api(req, res)
    if (!isOurs(req)) return res.writeHead(403).end()
    try {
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
  const port = Number(process.env.PORT ?? 5515)
  const board = createBoard(demo ? demoRun : undefined)
  createApp(createApi(board)).listen(port, '127.0.0.1', () => {
    console.log(`AI 작업 현황 서버가 켜졌습니다: http://localhost:${port}${demo ? ' (가상 목록)' : ''}`)
    watch(board)
  })
}
