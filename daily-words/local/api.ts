// 앱에 새 단어를 준다.
import type { IncomingMessage, ServerResponse } from 'node:http'
import { type Lang, LANGS } from '../src/words.ts'
import type { createStore } from './store.ts'

const BODY_MAX = 1_000_000
const WANT_MAX = 50

/** 다른 웹사이트가 이 서버의 내용을 읽거나 바꾸지 못하게 한다 */
export function isOurs(req: IncomingMessage): boolean {
  const host = req.headers.host ?? ''
  const name = host.replace(/:\d+$/, '')
  const known = name === 'localhost' || name === '127.0.0.1' || name.endsWith('.ts.net')
  const { origin } = req.headers
  return known && (!origin || (URL.canParse(origin) && new URL(origin).host === host))
}

async function readBody(req: IncomingMessage): Promise<string | null> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    // 중간에 그만 읽으면 거절한다는 답이 가기 전에 연결이 끊긴다.
    if (size <= BODY_MAX) chunks.push(chunk)
  }
  return size > BODY_MAX ? null : Buffer.concat(chunks).toString('utf8')
}

export function createApi(store: ReturnType<typeof createStore>) {
  return async (req: IncomingMessage, res: ServerResponse) => {
    const send = (status: number, body: object) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }).end(JSON.stringify(body)) }
    if (!isOurs(req)) return send(403, {})
    if (`${req.method} ${req.url}` !== 'POST /api/words') return send(404, {})
    const raw = await readBody(req)
    if (raw === null) return send(413, {})
    let body: { langs?: unknown; had?: unknown; want?: unknown }
    try { body = JSON.parse(raw) ?? {} } catch { return send(400, {}) }
    const { langs, had, want } = body
    if (!Array.isArray(langs) || !Array.isArray(had)) return send(400, {})
    send(200, store.take((Object.keys(LANGS) as Lang[]).filter((l) => langs.includes(l)), new Set(had.map(String)), Math.min(WANT_MAX, Math.max(0, Math.trunc(Number(want)) || 0))))
  }
}
