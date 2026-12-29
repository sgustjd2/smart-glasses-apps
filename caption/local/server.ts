// 내 맥에서 도는 서버. 앱 화면을 주고, 말소리를 글로 바꾼다. 소리와 글은 저장하지 않는다.
import { readFile } from 'node:fs/promises'
import { createServer, type IncomingMessage } from 'node:http'
import { extname, join, normalize, sep } from 'node:path'
import { isOurs } from '../../reminders/local/api.ts'
import { createSpeech } from '../../speak-abroad/local/speech.ts'

const DIST = join(import.meta.dirname, '..', 'dist')
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' }
/** 16kHz 16비트로 약 33초. 앱은 30초에 끊는다 */
const AUDIO_MAX = 1_050_000
type Speech = Pick<ReturnType<typeof createSpeech>, 'start' | 'transcribe'>

/** 정한 크기를 넘으면 null */
async function readBody(req: IncomingMessage): Promise<Buffer | null> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size <= AUDIO_MAX) chunks.push(chunk)
  }
  return size > AUDIO_MAX ? null : Buffer.concat(chunks)
}

export function createApp(speech: Speech, dist = DIST) {
  return createServer(async (req, res) => {
    const url = req.url ?? '/'
    const send = (status: number, body: object) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }).end(JSON.stringify(body)) }
    try {
      // 다른 웹사이트가 내 맥에 소리를 보내지 못하게 한다.
      if (!isOurs(req)) return send(403, {})
      // 누르자마자 모델을 올려 두어 기다리는 시간을 줄인다.
      if (req.method === 'POST' && url === '/api/warm' && req.headers['content-type'] === 'application/json') {
        speech.start().catch((e: Error) => console.error(e.message))
        return send(200, {})
      }
      if (req.method === 'POST' && url === '/api/hear' && req.headers['content-type'] === 'application/octet-stream') {
        const pcm = await readBody(req)
        if (!pcm) return send(413, {})
        const text = await speech.transcribe(pcm, 'ko').catch((e: Error) => { console.error(e.message); return null })
        return text === null ? send(502, { error: 'speech' }) : send(200, { text })
      }
      if (url.startsWith('/api/')) return send(404, {})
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

/** 가상 인식. 소리와 상관없이 같은 질문을 돌려준다 */
export const demoSpeech: Speech = {
  start: async () => {},
  transcribe: async () => '선생님, 이 프롬프트를 회사 문서에도 그대로 써도 되나요? 개인 정보가 들어 있는 문서라면 어떻게 해야 하는지도 궁금합니다.',
}

if (import.meta.main) {
  const demo = process.argv.includes('--demo')
  const port = Number(process.env.PORT ?? 5575)
  createApp(demo ? demoSpeech : createSpeech()).listen(port, '127.0.0.1', () => console.log(`질문 자막 서버가 켜졌습니다: http://localhost:${port}${demo ? ' (가상 인식)' : ''}`))
}
