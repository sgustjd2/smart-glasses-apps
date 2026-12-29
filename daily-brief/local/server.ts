// 앱 화면과, 다른 다섯 앱의 '읽기'만 모아서 주는 서버. 완료·적기·캘린더 연결은 여기로는 할 수 없다.
import { readFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { homedir } from 'node:os'
import { extname, join, normalize, sep } from 'node:path'
import { createApi as boardApi, createBoard, watch } from '../../ai-board/local/api.ts'
import { demoRun as demoAgents } from '../../ai-board/local/demo.ts'
import { createApi as nextApi, isOurs } from '../../next-event/local/api.ts'
import { demoIcs } from '../../next-event/local/demo.ts'
import { createSource } from '../../next-event/local/source.ts'
import { demoNews } from '../../news-headlines/local/demo.ts'
import { createFeed } from '../../news-headlines/local/feed.ts'
import type { News } from '../../news-headlines/src/news.ts'
import { demoFetch } from '../../rain-alert/local/demo.ts'
import { createRelay } from '../../rain-alert/local/relay.ts'
import { createApi as remindersApi } from '../../reminders/local/api.ts'
import { demoRun as demoReminders, demoSpeech } from '../../reminders/local/demo.ts'

const DIST = join(import.meta.dirname, '..', 'dist')
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' }

type Handler = (req: IncomingMessage, res: ServerResponse) => unknown
export type Sources = { forecast: ReturnType<typeof createRelay>; events: Handler; tasks: Handler; jobs: Handler; news: () => News | Promise<News> }

export function createApp(sources: Sources, dist = DIST) {
  return createServer(async (req, res) => {
    const url = req.url ?? '/'
    try {
      if (!isOurs(req)) return res.writeHead(403).end()
      const path = url.split('?')[0]
      if (path.startsWith('/api/') || path.startsWith('/relay/')) {
        if (req.method !== 'GET') return res.writeHead(404).end()
        if (path === '/api/events') return await sources.events(req, res)
        if (path === '/api/tasks') return await sources.tasks(req, res)
        if (path === '/api/jobs') return await sources.jobs(req, res)
        if (path === '/api/news') {
          const body = JSON.stringify(await sources.news())
          return res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }).end(body)
        }
        if (path !== '/relay/forecast') return res.writeHead(404).end()
        const answer = await sources.forecast(new Request(`http://relay${url.slice(6)}`))
        res.writeHead(answer.status, Object.fromEntries(answer.headers))
        return res.end(await answer.text())
      }
      const file = join(dist, normalize(decodeURIComponent(path)) === sep ? 'index.html' : normalize(decodeURIComponent(path)))
      if (!file.startsWith(dist + sep)) throw new Error('밖의 파일')
      const body = await readFile(file)
      res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' }).end(body)
    } catch (error) {
      console.error('요청 처리 실패', (error as NodeJS.ErrnoException).code ?? (error as Error).name)
      // 한 곳이 실패해도 서버와 나머지는 계속 돈다.
      if (!res.headersSent) res.writeHead(/^\/(api|relay)\//.test(url) ? 502 : 404, { 'Content-Type': 'application/json' }).end('{"error":"upstream"}')
    }
  })
}

if (import.meta.main) {
  const demo = process.argv.includes('--demo')
  const port = Number(process.env.PORT ?? 5525)
  const board = createBoard(demo ? demoAgents : undefined)
  watch(board)
  const file = process.env.CALENDAR_FILE ?? join(homedir(), '.even-g2', demo ? 'calendar-demo.txt' : 'calendar-url.txt')
  // '다음 일정'에서 나중에 연결한 주소도 읽도록 물을 때마다 파일을 다시 본다.
  const calendar = demo
    ? nextApi(createSource({ file, fixed: 'https://demo.invalid/', read: async () => demoIcs() }))
    : undefined
  let source: { at: string; api: Handler } | undefined
  const events: Handler = calendar ?? (async (req, res) => {
    const at = await readFile(file, 'utf8').catch(() => '')
    if (source?.at !== at) source = { at, api: nextApi(createSource({ file, fixed: process.env.CALENDAR_ICS_URL })) }
    return source.api(req, res)
  })
  createApp({
    forecast: createRelay(demo ? demoFetch : undefined),
    events,
    tasks: demo ? remindersApi(demoReminders(), Date.now, demoSpeech) : remindersApi(),
    jobs: boardApi(board),
    news: demo ? () => demoNews() : createFeed(),
  }).listen(port, '127.0.0.1', () => console.log(`오늘 브리핑 서버가 켜졌습니다: http://localhost:${port}${demo ? ' (가상 데이터)' : ''}`))
}
