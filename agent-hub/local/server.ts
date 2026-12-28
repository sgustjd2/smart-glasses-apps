// 내 컴퓨터에서 도는 서버. 안경의 음성 질문, 앱 화면, 작업 목록을 한 주소에서 준다.
import { createHash, timingSafeEqual } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { homedir } from 'node:os'
import { extname, join, normalize, sep } from 'node:path'
import type { Board } from '../src/types.ts'
import { type Agent, type Custom, customAgent, localAgents, missingAgents } from './agents.ts'
import { demoAgents } from './demo.ts'
import { Busy, createHub, type Hub } from './hub.ts'
import { answerVoice } from './voice.ts'

const DIST = join(import.meta.dirname, '..', 'dist')
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' }
const MAX_BODY = 64 * 1024
const MAX_QUESTION = 4000

const digest = (s: string) => createHash('sha256').update(s).digest()
const json = (res: ServerResponse, status: number, body: unknown) =>
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }).end(JSON.stringify(body))

async function readJson(req: IncomingMessage): Promise<any> {
  const parts: Buffer[] = []
  let size = 0
  for await (const part of req) {
    size += part.length
    if (size > MAX_BODY) throw new Error('너무 긺')
    parts.push(part)
  }
  return JSON.parse(Buffer.concat(parts).toString('utf8'))
}

/** 다른 웹사이트가 내 에이전트를 부르지 못하게 한다. 이름을 바꿔 끼우는 공격은 Host로 막는다 */
export function fromMyPage(req: IncomingMessage): boolean {
  const host = (req.headers.host ?? '').replace(/:\d+$/, '')
  if (host !== 'localhost' && host !== '127.0.0.1' && !host.endsWith('.ts.net')) return false
  const site = req.headers['sec-fetch-site']
  if (site && site !== 'same-origin' && site !== 'none') return false
  return req.method === 'GET' || (req.headers['content-type'] ?? '').startsWith('application/json')
}

function questionOf(messages: any): string {
  const content = messages.filter((m: any) => m.role === 'user').at(-1).content
  const text = (Array.isArray(content) ? content.map((p) => p.text ?? '').join(' ') : String(content)).trim()
  if (!text || text.length > MAX_QUESTION) throw new Error('질문이 비었거나 너무 긺')
  return text
}

export function createApp(hub: Hub, token: string, dist = DIST) {
  return createServer((req, res) => {
    // 요청 하나의 오류로 서버가 꺼지지 않게 한다.
    handle(req, res).catch((error) => {
      console.error('요청 처리 실패', error)
      if (!res.headersSent) res.writeHead(500)
      res.end()
    })
  })

  async function handle(req: IncomingMessage, res: ServerResponse) {
    if (!URL.canParse(req.url ?? '/', 'http://local')) return res.writeHead(400).end()
    const { pathname } = new URL(req.url ?? '/', 'http://local')

    const voice = pathname.match(/^(?:\/([a-z0-9-]+))?\/v1\/(chat\/completions|models)$/)
    if (voice) {
      if (!token || !timingSafeEqual(digest(req.headers.authorization ?? ''), digest(`Bearer ${token}`))) return json(res, 401, { error: { message: 'unauthorized' } })
      const [, agentId, what] = voice
      if (agentId && !hub.agents.some((a) => a.id === agentId)) return json(res, 404, { error: { message: 'unknown agent' } })
      if (what === 'models') return json(res, 200, { object: 'list', data: hub.agents.map((a) => ({ id: a.id, object: 'model' })) })
      if (req.method !== 'POST') return res.writeHead(405).end()
      let text
      try { text = questionOf((await readJson(req)).messages) } catch { return json(res, 400, { error: { message: 'bad request' } }) }
      const content = await answerVoice(hub, text, agentId)
      return json(res, 200, {
        id: `chatcmpl-${Date.now()}`, object: 'chat.completion', created: Math.floor(Date.now() / 1000), model: agentId ?? 'agent-hub',
        choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content } }],
      })
    }

    if (pathname === '/api/jobs') {
      if (!fromMyPage(req)) return res.writeHead(403).end()
      if (req.method === 'GET') return json(res, 200, { ...hub.board(), voice: !!token, missing: missingAgents(hub.agents) } satisfies Board)
      if (req.method !== 'POST') return res.writeHead(405).end()
      let agent, question
      try {
        const body = await readJson(req)
        agent = hub.agents.find((a) => a.id === body.agent)
        question = questionOf([{ role: 'user', content: body.question }])
      } catch { return res.writeHead(400).end() }
      if (!agent) return res.writeHead(400).end()
      try { return json(res, 200, hub.ask(agent.id, question)) } catch (error) {
        if (error instanceof Busy) return json(res, 429, { message: error.message })
        throw error
      }
    }

    try {
      const path = normalize(decodeURIComponent(pathname))
      const file = join(dist, path === sep ? 'index.html' : path)
      if (!file.startsWith(dist + sep)) throw new Error('밖의 파일')
      const body = await readFile(file)
      res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' }).end(body)
    } catch {
      res.writeHead(404).end()
    }
  }
}

/** 같은 id면 사람이 설정에 적은 것을 쓴다 */
export const withCustom = (found: Agent[], custom: Agent[]) => [...found.filter((a) => !custom.some((c) => c.id === a.id)), ...custom]

/** 설정 파일은 없어도 된다. first 이름 없이 말했을 때 맡을 에이전트 */
function readConfig(path: string): { first?: string; daily?: number; agents?: Custom[] } {
  try { return JSON.parse(readFileSync(path, 'utf8')) } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return {}
    throw new Error(`${path} 파일을 읽지 못했습니다: ${(error as Error).message}`)
  }
}

if (import.meta.main) {
  const demo = process.argv.includes('--demo')
  const port = Number(process.env.PORT ?? 5411)
  const dir = process.env.AGENT_HUB_DIR ?? join(homedir(), '.even-g2', 'agent-hub')
  const token = process.env.AGENT_HUB_TOKEN ?? process.env.G2_BRIDGE_TOKEN ?? ''
  const config = demo ? {} : readConfig(join(dir, 'config.json'))
  const cwd = join(dir, 'work')
  const agents = demo ? demoAgents() : withCustom(localAgents(cwd), (config.agents ?? []).map((c) => customAgent(c, cwd)))
  if (config.first) agents.sort((a, b) => Number(b.id === config.first) - Number(a.id === config.first))
  if (!agents.length) {
    console.error('쓸 수 있는 에이전트가 없습니다. README의 준비하기를 보세요.')
    process.exit(1)
  }
  if (token && token.length < 24) {
    console.error('AGENT_HUB_TOKEN은 24자보다 길어야 합니다.')
    process.exit(1)
  }
  const hub = createHub(agents, { dir: demo ? undefined : dir, daily: config.daily, log: (line) => console.log(new Date().toISOString(), line) })
  createApp(hub, token).listen(port, '127.0.0.1', () => {
    console.log(`에이전트 허브가 켜졌습니다: http://localhost:${port}${demo ? ' (가상 에이전트)' : ''}`)
    console.log(`에이전트: ${agents.map((a) => `${a.name}(/${a.id})`).join(', ')}`)
    console.log(token ? '안경 음성 연결: 켜짐' : '안경 음성 연결: 꺼짐(AGENT_HUB_TOKEN 없음). 웹 화면만 됩니다.')
  })
}
