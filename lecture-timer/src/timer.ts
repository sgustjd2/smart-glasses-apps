// 시간·진도 계산. SDK와 화면을 모르며, 현재 시각(now)은 항상 밖에서 받는다.

export type Section = { name: string; minutes: number }

export type AppState = {
  sections: Section[]
  status: 'idle' | 'running' | 'paused'
  /** 마지막으로 시작하기 전까지 쌓인 시간 */
  accumulatedMs: number
  /** 마지막으로 시작한 시각. 흐르는 중에만 값이 있다 */
  runningSince: number | null
  /** 구간마다 들어온 시점의 경과 시간. 마지막 항목이 현재 구간이다 */
  entries: number[]
}

export const MAX_MINUTES = 600
const MINUTE = 60_000

export const emptyState = (): AppState => ({
  sections: [], status: 'idle', accumulatedMs: 0, runningSince: null, entries: [0],
})

export const reset = (s: AppState): AppState => ({ ...emptyState(), sections: s.sections })

export const currentIndex = (s: AppState) => s.entries.length - 1

export function elapsedMs(s: AppState, now: number): number {
  return s.accumulatedMs + (s.runningSince === null ? 0 : Math.max(0, now - s.runningSince))
}

/** 앞에서부터 count개 구간의 예정 시간 합 */
function plannedMs(s: AppState, count: number): number {
  return s.sections.slice(0, count).reduce((sum, x) => sum + x.minutes, 0) * MINUTE
}

/** 전체 남은 시간. 음수면 초과 */
export const remainingMs = (s: AppState, now: number) => plannedMs(s, s.sections.length) - elapsedMs(s, now)

/** 계획과의 차이. 양수면 늦음, 음수면 빠름 */
export function deltaMs(s: AppState, now: number): number {
  const i = currentIndex(s)
  const atEntry = s.entries[i] - plannedMs(s, i)
  const ifFinishedNow = elapsedMs(s, now) - plannedMs(s, i + 1)
  return Math.max(atEntry, ifFinishedNow)
}

export function togglePlay(s: AppState, now: number): AppState {
  if (s.sections.length === 0) return s
  if (s.status === 'running') {
    return { ...s, status: 'paused', accumulatedMs: elapsedMs(s, now), runningSince: null }
  }
  return { ...s, status: 'running', runningSince: now }
}

export function nextSection(s: AppState, now: number): AppState {
  if (s.status === 'idle' || currentIndex(s) >= s.sections.length - 1) return s
  return { ...s, entries: [...s.entries, elapsedMs(s, now)] }
}

/** 이전 구간으로 돌아가면 그 구간에 처음 들어온 기록을 다시 쓴다 */
export function prevSection(s: AppState): AppState {
  return s.entries.length > 1 ? { ...s, entries: s.entries.slice(0, -1) } : s
}

export const serializeState = (s: AppState) => JSON.stringify(s)

const isTime = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0

export const isMinutes = (v: unknown): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= MAX_MINUTES

export function parseState(raw: string): AppState {
  let v: Partial<AppState> | null
  try {
    v = JSON.parse(raw)
  } catch {
    return emptyState()
  }
  const sections = v?.sections
  if (!Array.isArray(sections) || !sections.every((x) => typeof x?.name === 'string' && isMinutes(x.minutes))) {
    return emptyState()
  }
  const { status, accumulatedMs, runningSince, entries } = v as AppState
  const valid =
    sections.length > 0 &&
    (status === 'running' ? isTime(runningSince) : status === 'paused' && runningSince === null) &&
    isTime(accumulatedMs) &&
    Array.isArray(entries) && entries.every(isTime) && entries.length >= 1 && entries.length <= sections.length
  return valid ? { sections, status, accumulatedMs, runningSince, entries } : { ...emptyState(), sections }
}
