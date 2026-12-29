// 앱 화면과 오늘 모은 것을 주는 서버. 읽기만 하고 아무것도 바꾸지 않는다.
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { homedir } from 'node:os'
import { extname, join, normalize, sep } from 'node:path'
import { isOurs } from '../../next-event/local/api.ts'
import type { Run } from '../../reminders/local/mac.ts'
import type { Recap } from '../src/recap.ts'
import { demoRecap } from './demo.ts'
import { createLine } from './line.ts'
import { calendarSource, readMeetings, readSpent, taskSource } from './sources.ts'

const DIST = join(import.meta.dirname, '..', 'dist')
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' }
/** 여러 화면이 함께 물어도 맥의 앱은 한 번만 읽는다 */
const KEEP_MS = 30_000

type Options = { data: string; calendarUrl?: string; run?: Run; line?: ReturnType<typeof createLine>; now?: () => number }

export function createReader({ data, calendarUrl, run, line = createLine(), now = Date.now }: Options): () => Promise<Recap> {
  const events = calendarSource(join(data, 'calendar-url.txt'), calendarUrl)
  const tasks = taskSource(run)
  let kept: Promise<Recap> | undefined
  let at = -Infinity
  async function read(time: number): Promise<Recap> {
    const [e, t, meetings, spent] = await Promise.all([events(time), tasks(time), readMeetings(join(data, 'meetings'), time), readSpent(join(data, 'payments.json'), time)])
    return { at: time, events: e, ...t, meetings, spent }
  }
  return async () => {
    if (!kept || now() - at >= KEEP_MS) { at = now(); kept = read(at) }
    const recap = await kept
    return { ...recap, line: line.of(recap) }
  }
}

export function createApp(recap: () => Recap | Promise<Recap>, dist = DIST) {
  return createServer(async (req, res) => {
    const path = (req.url ?? '/').split('?')[0]
    if (!isOurs(req)) return res.writeHead(403).end()
    try {
      if (path === '/api/recap' && req.method === 'GET') {
        const body = JSON.stringify(await recap())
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
  const port = Number(process.env.PORT ?? 5535)
  const recap = demo ? () => demoRecap() : createReader({ data: process.env.GLASSES_DATA ?? join(homedir(), '.even-g2'), calendarUrl: process.env.CALENDAR_ICS_URL })
  createApp(recap).listen(port, '127.0.0.1', () => console.log(`하루 정리 서버가 켜졌습니다: http://localhost:${port}${demo ? ' (가상 데이터)' : ''}`))
}
