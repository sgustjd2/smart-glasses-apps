// 거리, 시간, 속도 계산. 시간은 시작한 시각과의 차이로, 거리는 위치를 다듬어 일정 거리 이상 움직였을 때만 더한다.

export type Point = { lat: number; lon: number; at: number }
export type Fix = Point & { accuracy?: number }
export type Phase = 'idle' | 'running' | 'paused' | 'finished'
export type State = {
  phase: Phase
  /** running일 때 마지막으로 이어 간 시각 */
  startedAt: number
  /** 그 전까지 흐른 시간 */
  done: number
  /** 미터 */
  dist: number
  /** 마지막으로 거리를 더한 곳. 멈추거나 끝내면 지운다 */
  anchor: Point | null
  /** 흔들림을 줄인 지금 위치와 그 불확실한 정도. 저장하지 않는다 */
  smooth: (Point & { variance: number; trail: Point[] }) | null
  /** 지금 속도를 구하는 [흐른 시간, 거리] */
  recent: [number, number][]
  /** 1km마다 그때까지 흐른 시간 */
  splits: number[]
  /** 저장한 시각 */
  seenAt: number
}

/** 이보다 오차가 큰 위치는 버린다(m) */
const MAX_ACCURACY = 35
/** 기준점에서 이만큼 움직여야 더한다(m) */
const MIN_MOVE = 8
/** 이보다 빠르면 튄 값이나 탈것으로 보고 더하지 않는다(m/s) */
const MAX_SPEED = 8
/** 위치를 다듬을 때 1초에 움직일 수 있다고 보는 거리(m) */
const DRIFT = 2
/** 이보다 오래 위치가 없었으면 끊긴 것으로 보고 앞 위치와 섞지 않는다 */
const GAP_MS = 30_000
/** 위치가 이보다 뜸하게 오면 덜 다듬어지므로, 기준점에서 더 멀어져야 센다 */
const SPARSE_MS = 3000
/** 탈것인지 보는 동안 */
const SPEED_WINDOW_MS = 10_000
const PACE_WINDOW_MS = 60_000
/** 이만큼 거리가 안 늘면 지금 속도를 비운다 */
const STILL_MS = 30_000
/** 앱이 이보다 오래 꺼져 있었으면 그때 멈춘 것으로 연다 */
const RESUME_LIMIT_MS = 30 * 60_000

export const idle = (): State => ({ phase: 'idle', startedAt: 0, done: 0, dist: 0, anchor: null, smooth: null, recent: [], splits: [], seenAt: 0 })

export const elapsed = (s: State, now: number) => s.done + (s.phase === 'running' ? Math.max(0, now - s.startedAt) : 0)

export function meters(a: Point, b: Point): number {
  const rad = Math.PI / 180
  const x = (b.lon - a.lon) * rad * Math.cos(((a.lat + b.lat) / 2) * rad)
  const y = (b.lat - a.lat) * rad
  return Math.hypot(x, y) * 6_371_000
}

export function addFix(s: State, fix: Fix): State {
  const accuracy = fix.accuracy !== undefined && fix.accuracy > 0 ? fix.accuracy : 15
  if (s.phase !== 'running' || accuracy > MAX_ACCURACY || (s.smooth && fix.at <= s.smooth.at)) return s
  const raw = { lat: fix.lat, lon: fix.lon, at: fix.at }
  const before = s.smooth && fix.at - s.smooth.at <= GAP_MS ? s.smooth : null
  // 바로 앞에 받은 위치에서 너무 멀면 튄 값이라 통째로 버린다. 정말 옮겨 갔다면 곧 끊긴 것으로 보고 다시 잡는다.
  const last = before?.trail.at(-1)
  if (last && meters(last, fix) > MAX_SPEED * ((fix.at - last.at) / 1000) + accuracy * 2) return s
  const trail = [...(before?.trail.filter((p) => fix.at - p.at <= SPEED_WINDOW_MS) ?? []), raw]
  // 다듬은 위치는 늦게 따라와 탈것을 놓치므로, 빠르기는 받은 위치 그대로 몇 초에 걸쳐 본다.
  const old = trail[0]
  if (fix.at - old.at >= SPEED_WINDOW_MS * 0.6 && meters(old, fix) / ((fix.at - old.at) / 1000) > MAX_SPEED) {
    return { ...s, smooth: { ...raw, variance: accuracy ** 2, trail }, anchor: raw }
  }
  // 앞 위치와 새 위치를 오차에 따라 섞는다(1차원 칼만 거름).
  let smooth = { ...raw, variance: accuracy ** 2, trail }
  if (before) {
    const variance = before.variance + ((fix.at - before.at) / 1000) * DRIFT ** 2
    const k = variance / (variance + accuracy ** 2)
    smooth = { lat: before.lat + k * (fix.lat - before.lat), lon: before.lon + k * (fix.lon - before.lon), at: fix.at, variance: (1 - k) * variance, trail }
  }
  const here = { lat: smooth.lat, lon: smooth.lon, at: fix.at }
  if (!s.anchor) return { ...s, smooth, anchor: here }
  const moved = meters(s.anchor, here)
  // 오차가 큰 곳에서는 서 있어도 흔들리므로 더 많이 움직여야 센다.
  const factor = !before || fix.at - before.at > SPARSE_MS ? 1.8 : 0.9
  if (moved < Math.max(MIN_MOVE, accuracy * factor)) return { ...s, smooth }
  // 너무 빠르면 더하지 않고 기준점만 옮긴다.
  if (moved / ((fix.at - s.anchor.at) / 1000) > MAX_SPEED) return { ...s, smooth, anchor: here }
  const t = elapsed(s, fix.at)
  const dist = s.dist + moved
  const splits = [...s.splits]
  while (splits.length < Math.floor(dist / 1000)) splits.push(t)
  const recent: [number, number][] = [...s.recent.filter(([at]) => t - at <= PACE_WINDOW_MS), [t, dist]]
  return { ...s, smooth, anchor: here, dist, splits, recent }
}

/** 1km에 걸리는 시간(ms). 서 있거나 아직 모르면 null */
export function currentPace(s: State, now: number): number | null {
  const last = s.recent.at(-1)
  if (s.phase !== 'running' || !last || elapsed(s, now) - last[0] > STILL_MS) return null
  const first = s.recent[0]
  const dist = last[1] - first[1]
  return dist >= MIN_MOVE ? ((last[0] - first[0]) / dist) * 1000 : null
}

/** 처음부터의 평균. 50m도 안 되면 null */
export const averagePace = (s: State, now: number) => (s.dist >= 50 ? (elapsed(s, now) / s.dist) * 1000 : null)

export type Action = 'tap' | 'swipe' | 'finish'

/** 누르기는 시작·멈춤·계속, 멈췄을 때 밀면 끝내기. 다른 때의 밀기는 화면이 처리한다 */
export function act(s: State, action: Action, now: number): State {
  const rest = { anchor: null, smooth: null, recent: [] }
  if (action === 'tap') {
    switch (s.phase) {
      case 'idle': return { ...idle(), phase: 'running', startedAt: now }
      case 'running': return { ...s, ...rest, phase: 'paused', done: elapsed(s, now) }
      case 'paused': return { ...s, phase: 'running', startedAt: now }
      case 'finished': return idle()
    }
  }
  if (s.phase === 'paused' && (action === 'swipe' || action === 'finish')) return { ...s, phase: 'finished' }
  if (s.phase === 'running' && action === 'finish') return { ...s, ...rest, phase: 'finished', done: elapsed(s, now) }
  return s
}

export const stateText = ({ smooth: _, ...s }: State, now: number) => JSON.stringify({ ...s, seenAt: now })

/** 저장한 글에서 되살린다. 깨졌으면 처음 상태 */
export function parseState(raw: string, now: number): State {
  let v: Partial<State>
  try { v = JSON.parse(raw) ?? {} } catch { return idle() }
  const number = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0
  const phase = (['running', 'paused', 'finished'] as const).find((p) => p === v.phase)
  if (!phase || !number(v.startedAt) || !number(v.done) || !number(v.dist) || !number(v.seenAt)) return idle()
  const a = v.anchor
  const s: State = {
    phase, startedAt: v.startedAt, done: v.done, dist: v.dist, seenAt: v.seenAt, smooth: null,
    anchor: a && Number.isFinite(a.lat) && Number.isFinite(a.lon) && number(a.at) ? a : null,
    recent: [],
    splits: Array.isArray(v.splits) ? v.splits.filter(number) : [],
  }
  if (phase !== 'running' || now - s.seenAt <= RESUME_LIMIT_MS) return s
  return { ...s, phase: 'paused', done: elapsed(s, s.seenAt), anchor: null }
}
