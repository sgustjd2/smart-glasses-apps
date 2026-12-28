// 이 컴퓨터의 AI 에이전트를 부르는 법. 질문은 항상 표준 입력으로 넘겨 명령으로 해석되지 않게 한다.
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import { delimiter, join } from 'node:path'

/** 에이전트의 사용 한도를 다 썼다 */
export class OverLimit extends Error {}
export type Reply = { text: string; usage?: string }
/** names 음성에서 부르는 이름("코덱스한테 …") */
export type Agent = { id: string; name: string; names: string[]; ask(prompt: string): Promise<Reply> }
/** 설정 파일의 한 줄. command 또는 url 하나를 쓴다 */
export type Custom = {
  id: string; name: string; names?: string[]
  command?: string[]
  url?: string; tokenEnv?: string; model?: string
  /** 답이 pending으로 시작하면 아직 하는 중이라는 뜻이다. poll을 보내 다시 묻는다 */
  pending?: string; poll?: string
}

/** 질문에 답하는 데 필요 없는 Codex 기능. 연결된 앱, 플러그인, 브라우저, 컴퓨터 조작까지 끈다 */
const CODEX_OFF = ['shell_tool', 'unified_exec', 'apps', 'browser_use', 'browser_use_external', 'in_app_browser', 'computer_use', 'plugins', 'image_generation', 'view_image', 'goals']
/** 저절로 찾는 에이전트와 연결하는 법. 화면에서 아직 없는 것을 알려 줄 때 쓴다 */
const KNOWN = [
  { id: 'claude', name: 'Claude Code', how: '컴퓨터에 Claude Code를 설치하고 로그인하세요.' },
  { id: 'codex', name: 'Codex (GPT)', how: '컴퓨터에 Codex를 설치하고 ChatGPT 계정으로 로그인하세요.' },
  { id: 'gemini', name: 'Gemini', how: 'Google AI Studio에서 결제를 연결하지 않은 프로젝트의 키를 만들어 AGENT_HUB_GEMINI_API_KEY로 넣으세요.' },
  { id: 'hermes', name: 'Hermes', how: '컴퓨터에 Hermes를 설치하고 모델을 설정하세요.' },
]
export const missingAgents = (agents: Agent[]) => KNOWN.filter((k) => !agents.some((a) => a.id === k.id))
/** 다른 곳에 쓰는 유료 키를 모르고 쓰지 않게 이름을 따로 둔다 */
const GEMINI_KEY = 'AGENT_HUB_GEMINI_API_KEY'
const LIMIT_MS = 10 * 60_000
const POLL_MS = 5000
const MAX_OUTPUT = 1_000_000

/** 구독 로그인 대신 유료 API 키를 쓰거나 비밀값이 에이전트로 넘어가지 않게 한다 */
export function childEnv(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(env).filter(([key]) => !/(_API_KEY|_TOKEN|_SECRET|_PASSWORD)$/i.test(key) && !/^CLAUDE/i.test(key)))
}

export function findCommand(name: string, env: NodeJS.ProcessEnv = process.env): string {
  if (/[\\/]/.test(name)) return existsSync(name) ? name : ''
  const ends = process.platform === 'win32' ? ['.exe', '.cmd'] : ['']
  for (const dir of (env.PATH ?? env.Path ?? '').split(delimiter)) for (const end of ends) if (dir && existsSync(join(dir, name + end))) return join(dir, name + end)
  return ''
}

export function runCommand(command: string[], input: string, cwd: string, limit = LIMIT_MS): Promise<string> {
  mkdirSync(cwd, { recursive: true })
  return new Promise((done, fail) => {
    const [bin, ...args] = command
    // 윈도우의 .cmd는 셸을 거쳐야 실행된다. 사람이 말한 글은 인자에 넣지 않으므로 해석될 것이 없다.
    const shell = bin.endsWith('.cmd')
    const child = spawn(shell ? `"${bin}"` : bin, args, { cwd, env: childEnv(), shell, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] })
    let out = ''
    let err = ''
    const timer = setTimeout(() => { child.kill(); fail(new Error('시간이 너무 오래 걸립니다')) }, limit)
    child.stdout.setEncoding('utf8').on('data', (s) => { if (out.length < MAX_OUTPUT) out += s })
    child.stderr.setEncoding('utf8').on('data', (s) => { err = (err + s).slice(-500) })
    child.on('error', (e) => { clearTimeout(timer); fail(e) })
    child.on('close', (code) => {
      clearTimeout(timer)
      if (code === 0) done(out.trim())
      else fail(new Error(`종료 코드 ${code}: ${err.trim() || out.trim().slice(-300)}`))
    })
    child.stdin.on('error', () => {})
    child.stdin.end(input)
  })
}

export function readClaude(out: string): Reply {
  const d = JSON.parse(out)
  if (d.is_error) throw new Error(String(d.result ?? d.subtype).slice(0, 300))
  return { text: String(d.result ?? ''), usage: `in=${d.usage?.input_tokens ?? 0} out=${d.usage?.output_tokens ?? 0} usd=${d.total_cost_usd ?? 0}` }
}

/** 쓸 수 있는 것만 돌려준다. 파일 쓰기와 명령 실행은 주지 않고 웹 검색만 준다 */
export function localAgents(cwd: string, env: NodeJS.ProcessEnv = process.env): Agent[] {
  const agents: Agent[] = []
  const hermes = findCommand('hermes', env)
  const claude = findCommand('claude', env)
  const codex = findCommand('codex', env)
  if (hermes) agents.push({
    id: 'hermes', name: 'Hermes', names: ['헤르메스', 'hermes'],
    ask: async (p) => ({ text: await runCommand([hermes, 'chat', '-Q', '--query-file', '-', '-t', 'web'], p, cwd) }),
  })
  if (claude) agents.push({
    id: 'claude', name: 'Claude Code', names: ['클로드', 'claude'],
    ask: async (p) => readClaude(await runCommand([claude, '-p', '--model', 'sonnet', '--restricted', '--strict-mcp-config', '--tools', 'WebSearch', '--allowedTools', 'WebSearch', '--no-session-persistence', '--output-format', 'json'], p, cwd)),
  })
  if (codex) agents.push({
    id: 'codex', name: 'Codex (GPT)', names: ['지피티', '챗지피티', '코덱스', '챗gpt', 'chatgpt', 'codex', 'gpt'],
    ask: async (p) => ({ text: await runCommand([codex, 'exec', '-s', 'read-only', ...CODEX_OFF.flatMap((f) => ['--disable', f]), '--no-subagents', '--web-search', 'live', '--ephemeral', '--skip-git-repo-check', '--ignore-user-config', '--color', 'never', '-'], p, cwd) }),
  })
  if (env[GEMINI_KEY]) {
    const gemini = customAgent({ id: 'gemini', name: 'Gemini', names: ['제미나이', '제미니', 'gemini'], url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', tokenEnv: GEMINI_KEY, model: 'gemini-helium' }, cwd, env)
    // 이 주소는 웹 검색을 못 한다. 날씨나 소식을 지어내지 않게 알려 준다.
    agents.push({ ...gemini, ask: (p) => gemini.ask(`오늘은 ${new Date().toLocaleDateString('ko', { dateStyle: 'full' })}이다. 너는 웹 검색을 할 수 없다. 날씨, 뉴스, 가격처럼 지금 확인해야 하는 것은 지어내지 말고 확인할 수 없다고 답하라.\n${p}`) })
  }
  return agents
}

export function customAgent(c: Custom, cwd: string, env: NodeJS.ProcessEnv = process.env, pollMs = POLL_MS): Agent {
  if (!/^[a-z0-9-]{1,30}$/.test(c.id) || !c.name || !c.command?.length === !c.url) throw new Error(`설정의 에이전트가 올바르지 않습니다: ${c.id}`)
  const base = { id: c.id, name: c.name, names: c.names ?? [c.name] }
  if (c.command) {
    const [name, ...args] = c.command
    const bin = findCommand(name, env)
    if (!bin) throw new Error(`명령을 찾지 못했습니다: ${name}`)
    return { ...base, ask: async (p) => ({ text: await runCommand([bin, ...args], p, cwd) }) }
  }
  const send = async (content: string) => {
    const token = c.tokenEnv ? env[c.tokenEnv] : ''
    if (c.tokenEnv && !token) throw new Error(`환경변수 ${c.tokenEnv}가 없습니다`)
    const res = await fetch(c.url!, {
      method: 'POST', signal: AbortSignal.timeout(LIMIT_MS),
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : null) },
      body: JSON.stringify({ model: c.model ?? 'default', messages: [{ role: 'user', content }], stream: false }),
    })
    if (res.status === 429) throw new OverLimit(`HTTP 429 ${(await res.text()).slice(0, 200)}`)
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return String((await res.json()).choices[0].message.content ?? '')
  }
  let before: Promise<unknown> = Promise.resolve()
  return {
    ...base,
    ask(p) {
      const now = () => talk(p)
      if (!c.poll) return now()
      // 다시 묻는 말에는 어느 질문인지 적을 수 없다. 답이 바뀌지 않게 한 번에 하나씩만 묻는다.
      const mine = before.then(now, now)
      before = mine
      return mine
    },
  }
  async function talk(p: string): Promise<Reply> {
    const until = Date.now() + LIMIT_MS
    let text = await send(p)
    while (c.pending && c.poll && text.startsWith(c.pending)) {
      if (Date.now() > until) throw new Error('시간이 너무 오래 걸립니다')
      await new Promise((r) => setTimeout(r, pollMs))
      text = await send(c.poll)
    }
    return { text }
  }
}
