// 앱 상태와 조작. SDK도 네트워크도 쓰지 않는다. 할 일은 effect로 돌려준다.
import type { ListResult, Problem } from './api.ts'
import type { Appliance, ControlResponse, Power } from './protocol.ts'

/** 화면이 바뀐 직후의 입력을 무시하는 시간. 가전 선택과 실행이 한 번에 넘어가지 않게 한다 */
export const GUARD_MS = 500
/**
 * 마지막 밀기 뒤 누르기를 무시하는 시간. 실기 미확인.
 * 연속으로 밀 때 안경이 밀기를 누르기로 잘못 보고한다는 사례가 있다: https://github.com/jarekbird/g2-tap-guard
 */
export const PRESS_AFTER_SWIPE_MS = 1_500
/** 이보다 오래된 값으로는 제어하지 않는다 */
export const OLD_MS = 2 * 60_000

export const REFRESH = 'refresh'

export type Item = Appliance & { readAt: number | null }
export type Effect = { type: 'refresh' } | { type: 'exit' } | { type: 'control'; id: string; action: Power }
export type Screen =
  | { name: 'list' }
  | { name: 'detail'; id: string }
  | { name: 'confirm'; id: string; action: Power; yes: boolean }
  | { name: 'pending'; id: string; action: Power }
  | { name: 'result'; id: string; action: Power; result: ControlResponse['result']; reason: string }

export type AppState = {
  configured: boolean
  /** 아직 받은 적이 없으면 null */
  appliances: Item[] | null
  problem: Problem | null
  loading: boolean
  /** 고른 가전의 id 또는 REFRESH */
  selected: string
  screen: Screen
  hidden: boolean
  /** 이 시각까지 모든 입력을 무시한다 */
  quietUntil: number
  /** 한 번 밀 때 이벤트가 겹쳐 오므로 이 시각까지 밀기를 무시한다 */
  swipeUntil: number
  /** 이 시각까지 누르기를 무시한다 */
  pressUntil: number
}

type Step = { state: AppState; effect: Effect | null }
const step = (state: AppState, effect: Effect | null = null): Step => ({ state, effect })

export const initialState = (configured: boolean): AppState => ({
  configured, appliances: null, problem: null, loading: false, selected: REFRESH,
  screen: { name: 'list' }, hidden: false, quietUntil: 0, swipeUntil: 0, pressUntil: 0,
})

export const find = (s: AppState, id: string) => s.appliances?.find((a) => a.id === id)

/** 지금 상태라고 믿을 수 없는 값인지 */
export function isOld(s: AppState, a: Item, now: number): boolean {
  const cut = s.problem === 'unreachable' || s.problem === 'app-key'
  return cut || a.link === 'error' || a.readAt === null || now - a.readAt >= OLD_MS
}

export const startRefresh = (s: AppState): AppState => ({ ...s, loading: true })

export function listed(s: AppState, res: ListResult, now: number): AppState {
  if (!res.ok) return { ...s, loading: false, problem: res.problem }
  const { appliances, problem } = res.value
  const next = appliances?.map((a) => ({ ...a, readAt: a.ageMs === null ? null : now - a.ageMs })) ?? s.appliances
  const first = !s.appliances || (s.selected !== REFRESH && !next?.some((a) => a.id === s.selected))
  return { ...s, loading: false, problem, appliances: next, selected: first ? (next?.[0]?.id ?? REFRESH) : s.selected }
}

export function controlled(s: AppState, res: ControlResponse, now: number): AppState {
  if (s.screen.name !== 'pending') return s
  const { id, action } = s.screen
  const appliances = s.appliances?.map((a): Item => {
    if (a.id !== id) return a
    const next = res.appliance
      ? { ...res.appliance, readAt: res.appliance.ageMs === null ? null : now - res.appliance.ageMs }
      : a
    return res.result === 'unknown' ? { ...next, link: 'error', actions: [] } : next
  }) ?? null
  return {
    ...s, appliances, quietUntil: now + GUARD_MS,
    screen: { name: 'result', id, action, result: res.result, reason: res.reason },
  }
}

const go = (s: AppState, screen: Screen, now: number): AppState => ({ ...s, screen, quietUntil: now + GUARD_MS })
const toList = (s: AppState, now: number) => go(s, { name: 'list' }, now)

/** 밀기 직후로 보고, 지금부터 다시 누르기를 막는다 */
const blockPress = (s: AppState, now: number): AppState => ({ ...s, pressUntil: now + PRESS_AFTER_SWIPE_MS })

/** 누르기 */
export function press(s: AppState, now: number): Step {
  // 무시한 누르기도 잘못 보고된 밀기일 수 있으므로 시간을 다시 잰다.
  if (now < s.pressUntil) return step(blockPress(s, now))
  if (s.hidden) return step({ ...s, hidden: false, quietUntil: now + GUARD_MS }, { type: 'refresh' })
  if (!s.configured || now < s.quietUntil) return step(s)
  const { screen } = s
  if (screen.name === 'list') {
    const a = find(s, s.selected)
    if (!a) return step(s, s.loading ? null : { type: 'refresh' })
    if (isOld(s, a, now)) return step(go(s, { name: 'detail', id: a.id }, now), { type: 'refresh' })
    const action = a.actions[0]
    return step(go(s, action ? { name: 'confirm', id: a.id, action, yes: false } : { name: 'detail', id: a.id }, now))
  }
  if (screen.name === 'confirm') {
    if (!screen.yes) return step(toList(s, now))
    const a = find(s, screen.id)
    // 확인 화면을 띄워 둔 사이 값이 오래됐으면 실행하지 않는다.
    if (!a || isOld(s, a, now)) return step(go(s, { name: 'detail', id: screen.id }, now), { type: 'refresh' })
    const { id, action } = screen
    return step(go(s, { name: 'pending', id, action }, now), { type: 'control', id, action })
  }
  if (screen.name === 'pending') return step(s)
  const unknown = screen.name === 'result' && screen.result === 'unknown'
  return step(toList(s, now), unknown ? { type: 'refresh' } : null)
}

/** 두 번 누르기: 안쪽 화면이면 목록으로, 목록이면 종료 */
export function back(s: AppState): Step {
  if (s.screen.name === 'list' || s.screen.name === 'pending') return step(s, { type: 'exit' })
  return step({ ...s, screen: { name: 'list' } })
}

/** 밀기: 아래 1, 위 -1 */
export function swipe(state: AppState, move: 1 | -1, now: number): AppState {
  // 겹쳐 와서 버리는 밀기도 손가락이 움직인 것이므로 누르기를 막는다.
  const s = blockPress(state, now)
  if (now < s.swipeUntil) return s
  if (s.hidden) return { ...s, hidden: false, swipeUntil: now + GUARD_MS }
  if (now < s.quietUntil) return s
  if (s.screen.name === 'confirm') {
    return { ...s, screen: { ...s.screen, yes: move === 1 }, swipeUntil: now + GUARD_MS }
  }
  if (s.screen.name !== 'list' || !s.appliances) return s
  const ids = [...s.appliances.map((a) => a.id), REFRESH]
  const at = Math.min(ids.length - 1, Math.max(0, ids.indexOf(s.selected) + move))
  return { ...s, selected: ids[at], swipeUntil: now + GUARD_MS }
}

/** 꼭 봐야 하는 안내, 처리 중, 실패·모름은 숨기지 않는다 */
export const canHide = (s: AppState): boolean =>
  !s.hidden && s.configured && s.appliances !== null && !s.loading && s.screen.name !== 'pending' &&
  !(s.screen.name === 'result' && s.screen.result !== 'confirmed')

export const hide = (s: AppState): AppState => ({ ...s, hidden: true, screen: { name: 'list' } })

/** 다른 화면에 가려졌다 돌아왔을 때 */
export const enter = (s: AppState, now: number): AppState => ({ ...s, hidden: false, quietUntil: now + GUARD_MS })
