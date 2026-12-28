// 켜 둔 Claude Code 작업을 `claude agents --json`으로 읽는다. 대화 기록은 열지 않고, 아무것도 바꾸지 않는다.
import { execFile } from 'node:child_process'
import { basename } from 'node:path'
import type { Job, State } from '../src/jobs.ts'

export type Run = () => Promise<string>
export class Failure extends Error {
  code: 'missing' | 'upstream'
  constructor(code: 'missing' | 'upstream') { super(code); this.code = code }
}

export const claudeAgents: Run = () => new Promise((done, fail) => {
  execFile('claude', ['agents', '--json'], { timeout: 15_000, maxBuffer: 5_000_000, windowsHide: true }, (error, stdout) => {
    if (error) return fail(new Failure((error as NodeJS.ErrnoException).code === 'ENOENT' ? 'missing' : 'upstream'))
    done(stdout)
  })
})

const REASONS: Record<string, string> = { 'permission prompt': '승인 필요', 'sandbox request': '승인 필요', 'worker request': '승인 필요', 'input needed': '답 필요', 'dialog open': '창이 열려 있음' }

/** 모르는 상태의 작업은 뺀다. since는 서버가 채운다 */
export async function readJobs(run: Run = claudeAgents): Promise<Job[]> {
  const raw = await run()
  let rows: unknown
  try { rows = JSON.parse(raw) } catch { throw new Failure('upstream') }
  if (!Array.isArray(rows)) throw new Failure('upstream')
  return rows.flatMap((r): Job[] => {
    if (typeof r?.sessionId !== 'string' || !['waiting', 'busy', 'idle'].includes(r.status)) return []
    const folder = typeof r.cwd === 'string' ? basename(r.cwd) : ''
    const state = r.status as State
    return [{ id: r.sessionId, name: typeof r.name === 'string' && r.name ? r.name : folder, folder, state, reason: state === 'waiting' ? (REASONS[r.waitingFor] ?? '확인 필요') : '', since: null }]
  })
}
