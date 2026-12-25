// 녹음을 받고 회의록을 준다.
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Note } from '../src/meeting.ts'
import type { createStore } from './store.ts'

const BODY_MAX = 2_000_000

/** 다른 웹사이트가 이 서버의 내용을 읽거나 바꾸지 못하게 한다 */
export function isOurs(req: IncomingMessage): boolean {
  const host = req.headers.host ?? ''
  const name = host.replace(/:\d+$/, '')
  const known = name === 'localhost' || name === '127.0.0.1' || name.endsWith('.ts.net')
  const { origin } = req.headers
  return known && (!origin || (URL.canParse(origin) && new URL(origin).host === host))
}

async function readBody(req: IncomingMessage): Promise<Buffer | null> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    // 중간에 그만 읽으면 거절한다는 답이 가기 전에 연결이 끊긴다.
    if (size <= BODY_MAX) chunks.push(chunk)
  }
  if (size > BODY_MAX) return null
  return Buffer.concat(chunks)
}

function readNotes(raw: string): Note[] | null {
  if (!raw) return null
  const v = JSON.parse(raw)
  if (!Array.isArray(v)) throw new Error('잘못된 기록')
  return v.filter((n) => Number.isFinite(n?.sec) && ['agenda', 'mark', 'gap'].includes(n.kind)).map((n) => ({ sec: n.sec, kind: n.kind, text: String(n.text).slice(0, 200) }))
}

export function createApi(store: ReturnType<typeof createStore>) {
  // 같은 파일에 겹쳐 쓰지 않게 녹음은 차례로 넣는다.
  let writing: Promise<unknown> = Promise.resolve()
  return async (req: IncomingMessage, res: ServerResponse) => {
    const send = (status: number, body: object) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }).end(JSON.stringify(body)) }
    if (!isOurs(req)) return send(403, {})
    const url = new URL(req.url ?? '/', 'http://x')
    if (url.pathname === '/api/meetings' && req.method === 'GET') return send(200, { meetings: store.list() })
    const [, id, part = ''] = url.pathname.match(/^\/api\/meetings\/(\d{8}-\d{6})(?:\/(\w+))?$/) ?? []
    if (!id) return send(404, {})
    const body = await readBody(req)
    if (!body) return send(413, {})
    const route = `${req.method} ${part}`
    if (route === 'POST audio') {
      const offset = Number(url.searchParams.get('offset'))
      const result = writing.then(() => store.append(id, offset, body))
      writing = result.catch(() => {})
      const done = await result
      return done ? send(done.ok ? 200 : 409, { size: done.size }) : send(410, {})
    }
    if (route === 'POST finish') return send(store.finish(id, readNotes(body.toString('utf8'))) ? 200 : 404, {})
    if (route === 'PUT summary') { store.setSummary(id, body.toString('utf8')); return send(200, {}) }
    if (route === 'GET script') { res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }).end(store.script(id)); return }
    if (route === 'DELETE ') { store.remove(id); return send(200, {}) }
    send(404, {})
  }
}
