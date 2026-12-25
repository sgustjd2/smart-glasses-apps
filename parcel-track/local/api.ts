// 택배 목록을 주고, 택배 문자를 받는다.
import type { IncomingMessage, ServerResponse } from 'node:http'
import { isDone, type Status } from '../src/parcels.ts'
import { readMessage } from './message.ts'
import type { createStore } from './store.ts'

const BODY_MAX = 10_000
/** 조회 서비스가 잦은 반복 조회를 권하지 않는다 */
const CHECK_MS = 30 * 60_000

type Options = {
  store: ReturnType<typeof createStore>
  /** 조회 키가 있을 때만 준다. 없으면 문자로 알게 된 것만 보여 준다 */
  track?: (carrier: string, number: string) => Promise<Status | string>
  now?: () => number
}

/** 다른 웹사이트가 이 서버의 내용을 읽거나 바꾸지 못하게 한다 */
export function isOurs(req: IncomingMessage): boolean {
  const host = req.headers.host ?? ''
  const name = host.replace(/:\d+$/, '')
  const known = name === 'localhost' || name === '127.0.0.1' || name.endsWith('.ts.net') || /^(?:10|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.[\d.]+$/.test(name)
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
  if (size > BODY_MAX) return null
  return Buffer.concat(chunks).toString('utf8')
}

export function createApi({ store, track, now = Date.now }: Options) {
  const asked = new Map<string, number>()
  let checking: Promise<void> | null = null
  async function checkAll() {
    for (const p of store.list(now())) {
      if (!track || !p.number || isDone(p) || now() - (asked.get(p.id) ?? -Infinity) < CHECK_MS) continue
      asked.set(p.id, now())
      store.checked(p.id, await track(p.carrier, p.number))
    }
  }

  return async (req: IncomingMessage, res: ServerResponse) => {
    const send = (status: number, body: object) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }).end(JSON.stringify(body)) }
    if (!isOurs(req)) return send(403, { error: '허용하지 않은 접속' })
    const url = new URL(req.url ?? '/', 'http://x')
    const route = `${req.method} ${url.pathname}`
    if (route === 'GET /api/parcels') {
      checking ??= checkAll().catch(() => console.error('택배 조회 실패')).finally(() => { checking = null })
      return send(200, { parcels: store.list(now()) })
    }
    if (route === 'DELETE /api/parcels') { store.remove(url.searchParams.get('id') ?? ''); return send(200, {}) }
    // 아이폰 단축어가 문자의 글을 그대로 보낸다.
    if (route === 'POST /api/message') {
      const text = await readBody(req)
      if (text === null) return send(413, { error: '글이 너무 김' })
      const parcel = readMessage(text, now())
      if (parcel) store.merge(parcel)
      return send(200, { added: !!parcel })
    }
    send(404, { error: '없는 주소' })
  }
}
