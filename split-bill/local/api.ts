// 카드 승인 문자를 받고 최근 결제를 준다.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { dirname } from 'node:path'
import type { Payment } from '../src/bill.ts'
import { readCard } from './card.ts'

const BODY_MAX = 10_000
const KEEP_MS = 24 * 3600_000
/** 같은 문자가 두 번 올 때가 있다 */
const SAME_MS = 60_000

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

export function createApi(file: string, now = Date.now) {
  let payments: Payment[] = []
  try { payments = JSON.parse(readFileSync(file, 'utf8')) } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
  const recent = () => payments.filter((p) => now() - p.at < KEEP_MS)
  /** 새 결제가 앞에 온다. 하루가 지난 것은 파일에서도 지운다 */
  function save(next: Payment[]) {
    payments = next
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
    writeFileSync(`${file}.new`, JSON.stringify(payments), { mode: 0o600 })
    renameSync(`${file}.new`, file)
  }
  function take(raw: string): boolean {
    const card = readCard(raw, now())
    if (!card) return false
    const { cancel, ...payment } = card
    const list = recent()
    const i = list.findIndex((p) => p.total === payment.total && (cancel || (p.shop === payment.shop && now() - p.at < SAME_MS)))
    if (cancel) save(list.filter((_, n) => n !== i))
    else if (i < 0) save([payment, ...list])
    return true
  }

  return async (req: IncomingMessage, res: ServerResponse) => {
    const send = (status: number, body: object) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }).end(JSON.stringify(body)) }
    if (!isOurs(req)) return send(403, {})
    const route = `${req.method} ${req.url}`
    if (route === 'GET /api/payments') return send(200, { payments: recent() })
    // 아이폰 단축어가 문자의 글을 그대로 보낸다.
    if (route === 'POST /api/message') {
      const text = await readBody(req)
      return text === null ? send(413, {}) : send(200, { added: take(text) })
    }
    send(404, {})
  }
}
