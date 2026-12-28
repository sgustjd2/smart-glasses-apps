// 내 컴퓨터의 서버에서 받는다. message는 화면에 그대로 보여 준다.
import type { Job } from './jobs.ts'

const MESSAGES: Record<string, string> = { missing: '이 컴퓨터에서 Claude Code를 찾지 못했습니다' }

export async function getJobs(): Promise<Job[]> {
  let code = 'offline'
  try {
    const response = await fetch('./api/jobs', { signal: AbortSignal.timeout(20_000) })
    const body = await response.json()
    if (response.ok) return body.jobs
    code = body.error
  } catch { /* 연결되지 않았거나 답을 읽지 못했다 */ }
  throw new Error(code === 'offline' ? '내 서버에 연결되지 않습니다' : (MESSAGES[code] ?? '상태를 읽지 못했습니다'))
}
