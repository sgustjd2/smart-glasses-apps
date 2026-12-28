// 서버와 앱이 함께 쓰는 모양과 순서
export type State = 'waiting' | 'busy' | 'idle'
export type Job = { id: string; name: string; folder: string; state: State; reason: string; since: number | null }

const ORDER: Record<State, number> = { waiting: 0, busy: 1, idle: 2 }
/** 답을 기다리는 것, 작업 중, 멈춘 것 순서. 같으면 방금 바뀐 것을 앞에 둔다 */
export const sortJobs = (jobs: Job[]) => [...jobs].sort((a, b) => ORDER[a.state] - ORDER[b.state] || (b.since ?? 0) - (a.since ?? 0) || a.name.localeCompare(b.name))

export const LABEL: Record<State, string> = { waiting: '답 필요', busy: '작업 중', idle: '멈춤' }

/** 바뀐 것을 본 때가 있을 때만 '3분 전'을 붙인다 */
export function ago(since: number | null, now: number): string {
  if (since === null) return ''
  const minutes = Math.floor(Math.max(0, now - since) / 60_000)
  return minutes < 1 ? '방금' : minutes < 60 ? `${minutes}분 전` : `${Math.floor(minutes / 60)}시간 전`
}
