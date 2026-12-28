// 앱이 부르는 두 가지. 목록 받기와 완료하기.
import type { IncomingMessage, ServerResponse } from 'node:http'
import { sortTasks, type Task } from '../src/tasks.ts'
import { completeOne, Failure, readTasks, type Run } from './mac.ts'

const CACHE_MS = 20_000
const MAX_TASKS = 100
const BODY_MAX = 2000

/** 다른 웹사이트가 이 서버의 내용을 읽거나 바꾸지 못하게 한다 */
export function isOurs(req: IncomingMessage): boolean {
  const host = req.headers.host ?? ''
  const name = host.replace(/:\d+$/, '')
  const known = name === 'localhost' || name === '127.0.0.1' || name.endsWith('.ts.net')
  const { origin } = req.headers
  return known && (!origin || (URL.canParse(origin) && new URL(origin).host === host))
}

export function createApi(run?: Run, now = Date.now) {
  let cache: { at: number; tasks: Task[] } | undefined
  let loading: Promise<Task[]> | undefined
  /** 완료하면 올려, 그전에 시작한 읽기의 결과를 기억하지 않는다 */
  let version = 0
  /** 한 번이라도 내보낸 것만 완료할 수 있다 */
  const known = new Set<string>()

  function load() {
    const from = version
    return (loading ??= readTasks(run).then((all) => {
      const tasks = sortTasks(all).slice(0, MAX_TASKS)
      tasks.forEach((t) => known.add(t.id))
      if (from === version) cache = { at: now(), tasks }
      return tasks
    }).finally(() => { loading = undefined }))
  }

  async function idOf(req: IncomingMessage): Promise<string> {
    let body = ''
    for await (const chunk of req) if (body.length <= BODY_MAX) body += chunk
    try { return String(JSON.parse(body).id) } catch { return '' }
  }

  return async (req: IncomingMessage, res: ServerResponse) => {
    const send = (status: number, body: object) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }).end(JSON.stringify(body)) }
    if (!isOurs(req)) return send(403, {})
    try {
      const route = `${req.method} ${req.url}`
      if (route === 'GET /api/tasks') return send(200, { tasks: cache && now() - cache.at < CACHE_MS ? cache.tasks : await load() })
      // JSON만 받는다. 다른 사이트의 폼은 이 형식을 보낼 수 없다.
      if (route === 'POST /api/complete' && req.headers['content-type'] === 'application/json') {
        const id = await idOf(req)
        if (!known.has(id)) return send(404, { error: 'missing' })
        await completeOne(id, run)
        version++
        cache = undefined
        loading = undefined
        return send(200, {})
      }
      send(404, {})
    } catch (error) {
      send(502, { error: error instanceof Failure ? error.code : 'upstream' })
    }
  }
}
