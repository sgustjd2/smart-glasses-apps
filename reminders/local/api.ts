// 앱이 부르는 것. 목록 받기, 완료하기, 말로 한 것 받아 적기와 적어 넣기.
import type { IncomingMessage, ServerResponse } from 'node:http'
import { createSpeech } from '../../speak-abroad/local/speech.ts'
import { sortTasks, type Task } from '../src/tasks.ts'
import { cleanTitle } from '../src/voice.ts'
import { addOne, completeOne, Failure, readTasks, type Run } from './mac.ts'

const CACHE_MS = 20_000
const MAX_TASKS = 100
const BODY_MAX = 2000
/** 16kHz 16비트로 약 18초 */
const AUDIO_MAX = 600_000
export type Speech = Pick<ReturnType<typeof createSpeech>, 'start' | 'transcribe'>

/** 다른 웹사이트가 이 서버의 내용을 읽거나 바꾸지 못하게 한다 */
export function isOurs(req: IncomingMessage): boolean {
  const host = req.headers.host ?? ''
  const name = host.replace(/:\d+$/, '')
  const known = name === 'localhost' || name === '127.0.0.1' || name.endsWith('.ts.net')
  const { origin } = req.headers
  return known && (!origin || (URL.canParse(origin) && new URL(origin).host === host))
}

/** 음성 인식은 처음 말할 때 켠다. 보고 완료만 하면 아무것도 더 필요 없다 */
export function createApi(run?: Run, now = Date.now, speech: Speech = createSpeech()) {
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

  /** 정한 크기를 넘으면 null */
  async function readBody(req: IncomingMessage, max: number): Promise<Buffer | null> {
    const chunks: Buffer[] = []
    let size = 0
    for await (const chunk of req) {
      size += chunk.length
      if (size <= max) chunks.push(chunk)
    }
    return size > max ? null : Buffer.concat(chunks)
  }
  async function field(req: IncomingMessage, name: 'id' | 'title'): Promise<string> {
    try { return String(JSON.parse(String(await readBody(req, BODY_MAX)))[name] ?? '') } catch { return '' }
  }
  function changed() {
    version++
    cache = undefined
    loading = undefined
  }

  return async (req: IncomingMessage, res: ServerResponse) => {
    const send = (status: number, body: object) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }).end(JSON.stringify(body)) }
    if (!isOurs(req)) return send(403, {})
    try {
      const route = `${req.method} ${req.url}`
      if (route === 'GET /api/tasks') return send(200, { tasks: cache && now() - cache.at < CACHE_MS ? cache.tasks : await load() })
      // JSON과 소리만 받는다. 다른 사이트의 폼은 이 형식을 보낼 수 없다.
      const type = req.headers['content-type']
      if (route === 'POST /api/complete' && type === 'application/json') {
        const id = await field(req, 'id')
        if (!known.has(id)) return send(404, { error: 'missing' })
        await completeOne(id, run)
        changed()
        return send(200, {})
      }
      if (route === 'POST /api/add' && type === 'application/json') {
        const title = cleanTitle(await field(req, 'title'))
        if (!title) return send(400, { error: 'empty' })
        // 실패로 끝나도 적혔을 수 있어, 기억해 둔 목록은 버린다.
        const id = await addOne(title, run).finally(changed)
        known.add(id)
        return send(200, { id })
      }
      // 누르자마자 모델을 올려 두어 기다리는 시간을 줄인다.
      if (route === 'POST /api/warm' && type === 'application/json') {
        speech.start().catch((e: Error) => console.error(e.message))
        return send(200, {})
      }
      if (route === 'POST /api/hear' && type === 'application/octet-stream') {
        const pcm = await readBody(req, AUDIO_MAX)
        if (!pcm) return send(413, {})
        const text = await speech.transcribe(pcm, 'ko').catch((e: Error) => { console.error(e.message); return null })
        return text === null ? send(502, { error: 'speech' }) : send(200, { text: cleanTitle(text) })
      }
      send(404, {})
    } catch (error) {
      send(502, { error: error instanceof Failure ? error.code : 'upstream' })
    }
  }
}
