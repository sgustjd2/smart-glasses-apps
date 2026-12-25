// 1초마다 들어오는 측정값으로 알릴 것을 정하고, 강의마다 분 단위 기록을 남긴다.
import { ALERT_MS, BREAK_SEC, FAST, FAST_AGAIN_SEC, FAST_HOLD_SEC, LONG_AGAIN_SEC, LONG_SEC, WINDOW_SEC } from './device.ts'
import type { Tick } from './meter.ts'

/** 1분의 [음절 수, 말한 시간(초)] */
export type Minute = [number, number]
export type Kind = 'fast' | 'long'
/** alerts는 [시작 뒤 몇 분째, 알림] */
export type Session = { at: number; seen: number; minutes: Minute[]; alerts: [number, Kind][] }
/** on은 듣는 중에 저장한 것인지. 폰이 잠기면 앱이 처음부터 다시 열릴 수 있어 이어서 듣는 데 쓴다 */
export type AppState = { sessions: Session[]; on: boolean }

const MAX_SESSIONS = 10
const MAX_MINUTES = 300
/** 이만큼 안에 다시 시작하면 같은 강의다 */
const SAME_MS = 30 * 60_000
/** 1분에 이만큼(초)은 말해야 빠르기를 믿는다 */
const MIN_SPEECH = 20
/** 평소 빠르기를 정하는 데 필요한 분 */
const MIN_MINUTES = 3

const num = (x: unknown) => typeof x === 'number' && Number.isFinite(x) && x >= 0
export function parseState(json: string): AppState {
  try {
    const { sessions: list, on } = JSON.parse(json)
    if (!Array.isArray(list)) return { sessions: [], on: false }
    return {
      on: on === true,
      sessions: list.filter((s) => num(s?.at) && num(s.seen) && Array.isArray(s.minutes) && Array.isArray(s.alerts)
        && s.minutes.every((m: unknown) => Array.isArray(m) && num(m[0]) && num(m[1]))
        && s.alerts.every((a: unknown) => Array.isArray(a) && num(a[0]) && (a[1] === 'fast' || a[1] === 'long'))).slice(0, MAX_SESSIONS),
    }
  } catch { return { sessions: [], on: false } }
}

/** 방금까지 듣던 중이면 다시 열렸을 때 묻지 않고 이어서 듣는다 */
const RESUME_MS = 3 * 60_000
export const shouldResume = (s: AppState, now: number) => s.on && !!s.sessions[0] && Math.abs(now - s.sessions[0].seen) < RESUME_MS

export const rateOf = ([syllables, speech]: Minute): number | null => (speech >= MIN_SPEECH ? syllables / speech : null)

/** 지난 기록의 가운뎃값. 아직 모자라면 null */
export function usualOf(sessions: Session[]): number | null {
  const rates = sessions.flatMap((s) => s.minutes.map(rateOf)).filter((x) => x !== null).sort((a, b) => a - b)
  return rates.length < MIN_MINUTES ? null : rates[Math.floor(rates.length / 2)]
}

/** 그 1분이 평소보다 빨랐는지 */
export function isFast(m: Minute, usual: number | null): boolean {
  const rate = rateOf(m)
  return rate !== null && usual !== null && rate >= usual * FAST
}

/** 새 강의를 맨 앞에 만들거나, 방금 하던 강의를 잇는다 */
export function openSession(state: AppState, now: number): AppState {
  const last = state.sessions[0]
  if (last && now >= last.seen && now - last.seen < SAME_MS && now - last.at < MAX_MINUTES * 60_000) return state
  return { ...state, sessions: [{ at: now, seen: now, minutes: [], alerts: [] }, ...state.sessions].slice(0, MAX_SESSIONS) }
}

export function createCoach() {
  let recent: Tick[] = []
  let run = 0
  let hold = 0
  let fastAt = -Infinity
  let longAt = -Infinity
  let alertAt = -Infinity
  let clock = 0
  let heard = 0
  const speed = (): number | null => {
    const speech = recent.reduce((a, t) => a + t.speech, 0)
    return speech < WINDOW_SEC / 2 ? null : recent.reduce((a, t) => a + t.syllables, 0) / speech
  }
  return {
    /** 최근 빠르기가 평소의 몇 배인지 */
    ratio(usual: number | null) { const now = speed(); return now && usual ? now / usual : null },
    /** 쉬지 않고 말한 시간(초) */
    run: () => run,
    /** 들은 시간과, 그 가운데 말한 시간(초) */
    listened: () => ({ clock, heard }),
    /** 소리가 끊겼거나 쉬었다 돌아왔다. 그사이는 말한 것으로도 쉰 것으로도 세지 않는다 */
    gap() { recent = []; run = hold = 0; longAt = -Infinity },
    step(t: Tick, usual: number | null): Kind | null {
      clock++
      heard += t.speech
      recent.push(t)
      if (recent.length > WINDOW_SEC) recent.shift()
      if (t.quiet >= BREAK_SEC) { run = 0; longAt = -Infinity } else run++
      const now = speed()
      hold = now && usual && now >= usual * FAST && t.quiet < BREAK_SEC ? hold + 1 : 0
      // 앞의 알림을 다 보여 준 뒤에 다음 것을 띄운다.
      if (clock - alertAt <= ALERT_MS / 1000) return null
      if (hold >= FAST_HOLD_SEC && clock - fastAt >= FAST_AGAIN_SEC) { alertAt = fastAt = clock; return 'fast' }
      if (run >= LONG_SEC && clock - longAt >= LONG_AGAIN_SEC) { alertAt = longAt = clock; return 'long' }
      return null
    },
  }
}

/** 맨 앞 강의에 1초를 더한다 */
export function addTick(state: AppState, t: Tick, alert: Kind | null, now: number): AppState {
  const [s, ...rest] = state.sessions
  const at = Math.max(0, Math.floor((now - s.at) / 60_000))
  if (at >= MAX_MINUTES) return state
  const minutes = [...s.minutes]
  while (minutes.length <= at) minutes.push([0, 0])
  minutes[at] = [minutes[at][0] + t.syllables, Math.round((minutes[at][1] + t.speech) * 100) / 100]
  return { ...state, sessions: [{ ...s, seen: now, minutes, alerts: alert ? [...s.alerts, [at, alert]] : s.alerts }, ...rest] }
}
