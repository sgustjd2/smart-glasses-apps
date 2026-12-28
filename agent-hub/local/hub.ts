// 질문을 받아 에이전트에게 맡기고 결과를 보관한다. 안경 음성과 웹 화면이 같은 목록을 쓴다.
import { randomUUID } from 'node:crypto'
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { basename, extname, join } from 'node:path'
import type { Job } from '../src/types.ts'
import { type Agent, OverLimit } from './agents.ts'

const KEEP = 50
const MAX_RUNNING = 3
const MAX_ANSWER = 20_000
/** Even 앱이 같은 요청을 두 번 보낸다는 보고가 있다. 이 시간 안의 같은 질문은 한 번만 맡긴다 */
const SAME_MS = 15_000
/** 이어 묻기에 쓰는 지난 대화 */
const RECENT_MS = 30 * 60_000
const RECENT = 3
const RULES = '안경 화면과 폰에서 읽는 답이다. 한국어로 핵심부터 짧게 답하고 마크다운과 이모지는 쓰지 마라. 되묻지 말고 아는 만큼 답하라.'

export class Busy extends Error {}
export type Options = { dir?: string; daily?: number; now?: () => number; log?: (line: string) => void }

export function createHub(agents: Agent[], { dir, daily = 100, now = Date.now, log = () => {} }: Options = {}) {
  const file = dir && join(dir, 'jobs.json')
  const inbox = dir && join(dir, 'inbox')
  const ends = new Map<string, Promise<void>>()
  let jobs: Job[] = []
  if (inbox) mkdirSync(inbox, { recursive: true, mode: 0o700 })
  if (file) {
    try { jobs = JSON.parse(readFileSync(file, 'utf8')) } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') log(`기록을 읽지 못해 새로 시작합니다: ${(error as Error).message}`)
    }
    for (const job of jobs) if (job.state === 'running') Object.assign(job, { state: 'failed', answer: '컴퓨터의 서버가 다시 켜져 중단됐습니다.', endedAt: now() })
  }
  /** "새 대화"라고 한 때. 이보다 먼저 물은 것은 이어 묻기에서 뺀다 */
  const fresh = new Map<string, number>()
  let day = ''
  let used = 0

  function save() {
    jobs = jobs.slice(-KEEP)
    if (!file) return
    writeFileSync(`${file}.tmp`, JSON.stringify(jobs), { mode: 0o600 })
    renameSync(`${file}.tmp`, file)
  }

  function promptOf(agent: Agent, question: string): string {
    const past = jobs.filter((j) => j.agent === agent.id && j.question && j.state === 'done' && j.at > (fresh.get(agent.id) ?? 0) && now() - j.endedAt < RECENT_MS).slice(-RECENT)
    const talk = past.map((j) => `사용자: ${j.question}\n답: ${j.answer.slice(0, 1000)}`).join('\n')
    return `${RULES}\n\n${talk ? `[지난 대화]\n${talk}\n\n` : ''}[질문]\n${question}`
  }

  function ask(agentId: string, question: string): Job {
    const agent = agents.find((a) => a.id === agentId)
    if (!agent) throw new Error('없는 에이전트')
    const same = jobs.findLast((j) => j.agent === agentId && j.question === question)
    if (same && (same.state === 'running' || now() - Math.max(same.at, same.endedAt) < SAME_MS)) return same
    if (jobs.filter((j) => j.state === 'running').length >= MAX_RUNNING) throw new Busy('이미 세 가지 일을 하는 중이에요. 잠시 뒤에 다시 말해 주세요.')
    const today = new Date(now()).toDateString()
    if (today !== day) { day = today; used = 0 }
    if (used >= daily) throw new Busy(`오늘 맡길 수 있는 ${daily}번을 다 썼어요.`)
    used++

    const prompt = promptOf(agent, question)
    const job: Job = { id: randomUUID(), agent: agent.id, from: agent.name, question, state: 'running', answer: '', at: now(), endedAt: 0 }
    jobs.push(job)
    save()
    const end = (state: Job['state'], answer: string, note: string) => {
      Object.assign(job, { state, answer: answer.slice(0, MAX_ANSWER), endedAt: now() })
      ends.delete(job.id)
      save()
      // 질문과 답은 기록에 남기지 않는다.
      log(`${agent.id} ${state} ${((job.endedAt - job.at) / 1000).toFixed(1)}s ${note}`)
    }
    ends.set(job.id, agent.ask(prompt).then(
      ({ text, usage }) => text.trim() ? end('done', text.trim(), usage ?? '') : end('failed', '답이 비어 있습니다.', ''),
      (error) => end('failed', error instanceof OverLimit ? `${agent.name}의 사용 한도를 다 썼습니다. 다른 에이전트에게 물어보세요.` : '답을 받지 못했습니다. 컴퓨터에서 확인해 주세요.', String(error?.message ?? error).slice(0, 300)),
    ))
    return job
  }

  /** 끝나거나 ms가 지날 때까지 기다린다 */
  async function wait(job: Job, ms: number): Promise<Job> {
    let timer: NodeJS.Timeout | undefined
    await Promise.race([ends.get(job.id), new Promise((r) => { timer = setTimeout(r, ms) })])
    clearTimeout(timer)
    return job
  }

  /** 다른 에이전트가 inbox 폴더에 넣은 글을 소식으로 옮긴다. 파일 이름이 보낸 이름이다 */
  function readInbox() {
    if (!inbox) return
    let changed = false
    for (const name of readdirSync(inbox)) try {
      const path = join(inbox, name)
      const info = statSync(path)
      // 아직 쓰는 중인 파일은 다음에 읽는다.
      if (!['.txt', '.md'].includes(extname(name)) || !info.isFile() || Date.now() - info.mtimeMs < 1000) continue
      const text = readFileSync(path, 'utf8').trim().slice(0, MAX_ANSWER)
      rmSync(path)
      if (!text) continue
      jobs.push({ id: randomUUID(), agent: 'inbox', from: basename(name, extname(name)).slice(0, 30), question: '', state: 'done', answer: text, at: now(), endedAt: now() })
      changed = true
    } catch (error) { log(`소식 파일을 읽지 못했습니다: ${(error as Error).message}`) }
    if (changed) save()
  }

  return {
    agents, ask, wait,
    board() {
      readInbox()
      return { agents: agents.map(({ id, name, names }) => ({ id, name, call: names[0] ?? name })), jobs: jobs.slice(-20).reverse() }
    },
    /** 지난 대화를 잊는다. agentId가 없으면 모두 */
    forget(agentId?: string) { for (const a of agents) if (!agentId || a.id === agentId) fresh.set(a.id, now()) },
    promise(job: Job) { job.promised = true; save() },
    /** "결과 알려줘"의 답. 기다리라고 한 일이 먼저이고, 없으면 가장 새 질문이다. 소식은 빼고 찾는다 */
    result(agentId?: string): Job | undefined {
      const mine = jobs.filter((j) => j.question && (!agentId || j.agent === agentId))
      return mine.findLast((j) => j.promised) ?? mine.at(-1)
    },
  }
}
export type Hub = ReturnType<typeof createHub>
