// 내 컴퓨터에서 도는 서버. 앱 화면을 주고 '대화하기'의 소리를 글로 바꿔 옮긴다. 소리와 글은 저장하지 않는다.
import { readFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { extname, join, normalize } from 'node:path'
import { createSpeech } from './speech.ts'
import { type Ask, askOllama, findModel, toForeign, toKorean } from './translate.ts'

/** 16kHz 16비트로 약 60초 */
const BODY_MAX = 2_000_000
const DIST = join(import.meta.dirname, '..', 'dist')
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' }

/** 다른 웹사이트가 이 서버를 쓰지 못하게 한다 */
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
    if (size <= BODY_MAX) chunks.push(chunk)
  }
  return size > BODY_MAX ? null : Buffer.concat(chunks)
}

type Deps = { speech: ReturnType<typeof createSpeech>; ask: Ask; model: () => Promise<string | undefined> }

export function createApi({ speech, ask, model }: Deps) {
  let warm: 'no' | 'busy' | 'yes' | 'failed' = 'no'
  let failedAt = 0
  /** 음성 인식과 번역 모델을 미리 올려 둔다. 처음에는 내려받느라 오래 걸린다 */
  async function warmUp() {
    // 안 되는 컴퓨터에서 계속 다시 켜지 않게, 실패하면 1분 뒤에 다시 해 본다
    if (warm === 'busy' || warm === 'yes' || (warm === 'failed' && Date.now() - failedAt < 60_000)) return
    warm = 'busy'
    try {
      if (!(await model())) throw new Error('Ollama에 받아 둔 모델이 없습니다')
      await Promise.all([speech.start(), toKorean(ask, 'こんにちは', 'ja')])
      warm = 'yes'
    } catch (error) {
      warm = 'failed'
      failedAt = Date.now()
      console.error('대화하기 준비 실패', (error as Error).message)
    }
  }
  return async (req: IncomingMessage, res: ServerResponse) => {
    const send = (status: number, body: object) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }).end(JSON.stringify(body)) }
    if (!isOurs(req)) return send(403, {})
    const url = new URL(req.url ?? '/', 'http://x')
    if (url.pathname === '/api/status' && req.method === 'GET') {
      void warmUp()
      return send(200, { talk: warm === 'yes', failed: warm === 'failed' })
    }
    const lang = url.searchParams.get('lang')
    if (req.method !== 'POST' || (lang !== 'ja' && lang !== 'en')) return send(404, {})
    if (url.pathname !== '/api/say' && url.pathname !== '/api/hear') return send(404, {})
    const pcm = await readBody(req)
    if (!pcm) return send(413, {})
    if (url.pathname === '/api/say') {
      const ko = await speech.transcribe(pcm, 'ko')
      return send(200, ko ? { ko, ...(await toForeign(ask, ko, lang)) } : { ko: '' })
    }
    const heard = await speech.transcribe(pcm, lang)
    send(200, { ko: heard ? await toKorean(ask, heard, lang) : '' })
  }
}

export function createApp(api: ReturnType<typeof createApi>, dist = DIST) {
  return createServer(async (req, res) => {
    const url = req.url ?? '/'
    if (url.startsWith('/api/')) return api(req, res).catch((error) => { console.error('요청 처리 실패', error.message); res.headersSent || res.writeHead(500).end() })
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

export const talkApi = (speech = createSpeech()) => createApi({ speech, ask: askOllama, model: findModel })

if (import.meta.main) {
  const port = Number(process.env.PORT ?? 5403)
  createApp(talkApi()).listen(port, '127.0.0.1', () => console.log(`내 말 통역 서버가 켜졌습니다: http://localhost:${port}`))
}
