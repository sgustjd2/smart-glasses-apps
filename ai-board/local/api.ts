// 앱이 부르는 것은 목록 받기 하나다.
import type { IncomingMessage, ServerResponse } from 'node:http'
import { type Job, sortJobs, type State } from '../src/jobs.ts'
import { Failure, readJobs, type Run } from './claude.ts'

/** 다른 웹사이트가 이 서버의 내용을 읽지 못하게 한다 */
export function isOurs(req: IncomingMessage): boolean {
  const host = req.headers.host ?? ''
  const name = host.replace(/:\d+$/, '')
  const known = name === 'localhost' || name === '127.0.0.1' || name.endsWith('.ts.net')
  const { origin } = req.headers
  return known && (!origin || (URL.canParse(origin) && new URL(origin).host === host))
}

/** 상태가 바뀐 때를 기억하며 읽는다. 처음 본 것은 언제 바뀌었는지 모른다 */
export function createBoard(run?: Run, now = Date.now) {
  let seen: Map<string, { state: State; since: number | null }> | undefined
  let loading: Promise<Job[]> | undefined
  return () => (loading ??= readJobs(run).then((jobs) => {
    const next = new Map<string, { state: State; since: number | null }>()
    const dated = jobs.map((job) => {
      const before = seen?.get(job.id)
      // 켜진 뒤에 새로 나타난 것과 상태가 바뀐 것만 시각을 안다.
      const since = before?.state === job.state ? before.since : seen ? now() : null
      next.set(job.id, { state: job.state, since })
      return { ...job, since }
    })
    seen = next
    return sortJobs(dated)
  }).finally(() => { loading = undefined }))
}

/** 상태가 바뀐 때를 알려면 앱이 묻지 않을 때도 본다 */
const WATCH_MS = 5000
export function watch(board: () => Promise<unknown>) {
  const again = () => board().catch(() => {}).finally(() => setTimeout(again, WATCH_MS).unref())
  void again()
}

export function createApi(board = createBoard()) {
  return async (req: IncomingMessage, res: ServerResponse) => {
    const send = (status: number, body: object) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }).end(JSON.stringify(body)) }
    if (!isOurs(req)) return send(403, {})
    if (`${req.method} ${req.url}` !== 'GET /api/jobs') return send(404, {})
    try { send(200, { jobs: await board() }) } catch (error) { send(502, { error: error instanceof Failure ? error.code : 'upstream' }) }
  }
}
