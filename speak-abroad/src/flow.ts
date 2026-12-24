// 앱 흐름. SDK, 화면, 시계를 모른다. 이벤트를 받아 다음 상태와 할 일(effects)을 돌려준다.
import { ARM_MS, SCREEN_GUARD_MS, SOUND_GUARD_MS, SWIPE_GAP_MS } from './device.ts'
import type { Card, Group } from './phrases.ts'

/** 돌아갈 자리. 보는 동안 폰에서 문장 목록이 바뀌었으면 null */
type Origin = { group: number; index: number } | null

/**
 * untested: 앱을 연 뒤 소리가 난 적이 없고 이번에도 시작되지 않음. 폰에서 소리 시험을 하지 않았을 때다
 * blocked: 전에는 났지만 이번에 시작되지 않음. noVoice: 그 언어의 음성이 폰에 없음
 */
export type SpeakProblem = 'untested' | 'blocked' | 'noVoice' | 'failed'
export type SpeakEnd = SpeakProblem | 'done'

export type Screen =
  | { name: 'menu'; index: number }
  | { name: 'list'; group: number; index: number }
  /**
   * arming: 누른 뒤 잠깐 기다리는 상태. 두 번 누르기가 누르기로 먼저 들어와도 소리를 내지 않는다
   * starting: 폰에 읽어 달라고 했고 아직 시작했다는 신호가 없음. on: 시작했다는 신호를 받음
   */
  | {
    name: 'card'; card: Card; origin: Origin; page: number
    sound: 'off' | 'arming' | 'starting' | 'on'; speakId: number; result: SpeakEnd | null
  }

export type State = {
  groups: Group[]
  screen: Screen
  hidden: boolean
  /** 지금 화면이 나타난 시각 */
  enteredAt: number
  lastSwipeAt: number
  /** 이 시각 전에는 누르기로 소리를 내지 않는다 */
  soundBlockedUntil: number
  nextId: number
  /** 화면이 바뀔 때마다 늘어난다. 지난 숨김 신호를 가려낸다 */
  turn: number
}

export type Event =
  | { type: 'library'; groups: Group[] }
  | { type: 'press' }
  | { type: 'doublePress' }
  /** pages: 지금 문장이 몇 쪽인지 */
  | { type: 'swipe'; direction: 'next' | 'prev'; pages: number }
  | { type: 'armed'; speakId: number }
  | { type: 'speakStarted'; speakId: number }
  | { type: 'spoken'; speakId: number; result: SpeakEnd }
  | { type: 'idle'; turn: number }
  | { type: 'background' }

export type Effect =
  | { type: 'armTimer'; speakId: number; ms: number }
  | { type: 'speak'; speakId: number; card: Card }
  | { type: 'stopSpeak' }
  | { type: 'idleTimer'; turn: number }
  | { type: 'exit' }

type Step = { state: State; effects: Effect[] }

export const initialState = (): State => ({
  groups: [], screen: { name: 'menu', index: 0 }, hidden: false,
  enteredAt: 0, lastSwipeAt: -Infinity, soundBlockedUntil: 0, nextId: 1, turn: 0,
})

/** at: 뒤로 가지 않는 시계의 현재 시각(ms) */
export function step(s: State, event: Event, at: number): Step {
  const next = handle(s, event, at)
  const { state } = next
  // 문장 목록과 문장 화면만 숨긴다. 첫 화면과 읽는 화면은 비우지 않는다.
  if (state === s || state.hidden || !canHide(state.screen)) return next
  const turn = state.turn + 1
  return { state: { ...state, turn }, effects: [...next.effects, { type: 'idleTimer', turn }] }
}

const canHide = (screen: Screen) => screen.name === 'list' || (screen.name === 'card' && screen.sound === 'off')

const clamp = (i: number, length: number) => Math.max(0, Math.min(i, length - 1))

function handle(s: State, event: Event, at: number): Step {
  const screen = s.screen
  const stay: Step = { state: s, effects: [] }
  const go = (to: Screen, ...effects: Effect[]): Step => ({ state: { ...s, screen: to, enteredAt: at }, effects })
  const wake: Step = { state: { ...s, hidden: false, enteredAt: at }, effects: [] }
  const menu = (index: number): Screen => ({ name: 'menu', index })

  switch (event.type) {
    case 'library': {
      const state = { ...s, groups: event.groups }
      // 보고 있던 자리가 사라졌거나 달라졌을 수 있다. 문장을 보는 중에는 화면을 그대로 둔다.
      if (screen.name === 'menu') return { state: { ...state, screen: menu(clamp(screen.index, state.groups.length)) }, effects: [] }
      if (screen.name === 'list') return { state: { ...state, screen: menu(0), hidden: false, enteredAt: at }, effects: [] }
      return { state: { ...state, screen: { ...screen, origin: null } }, effects: [] }
    }

    case 'press': {
      if (at < s.soundBlockedUntil && screen.name === 'card' && screen.sound === 'off') {
        // 잘못된 누르기가 이어지면 막는 시간도 이어진다
        return { state: { ...s, soundBlockedUntil: at + SOUND_GUARD_MS }, effects: [] }
      }
      if (s.hidden) return wake
      if (at - s.enteredAt < SCREEN_GUARD_MS || at - s.lastSwipeAt < SWIPE_GAP_MS) return stay
      switch (screen.name) {
        case 'menu':
          return s.groups[screen.index] ? go({ name: 'list', group: screen.index, index: 0 }) : stay
        case 'list': {
          const { group, index } = screen
          const { lang, ko, text, pron } = s.groups[group].phrases[index]
          return go({
            name: 'card', card: { lang, ko, text, pron }, origin: { group, index }, page: 0,
            sound: 'off', speakId: 0, result: null,
          })
        }
        case 'card': {
          if (screen.sound === 'arming') return stay
          if (screen.sound !== 'off') return go({ ...screen, sound: 'off' }, { type: 'stopSpeak' })
          const speakId = s.nextId
          const { state, effects } = go(
            { ...screen, sound: 'arming', speakId, result: null }, { type: 'armTimer', speakId, ms: ARM_MS },
          )
          return { state: { ...state, nextId: speakId + 1 }, effects }
        }
      }
    }

    case 'doublePress':
      if (s.hidden) return wake
      switch (screen.name) {
        case 'menu':
          return { state: s, effects: [{ type: 'exit' }] }
        case 'list':
          return go(menu(screen.group))
        case 'card':
          return go(
            screen.origin ? { name: 'list', ...screen.origin } : menu(0),
            ...(isReading(screen.sound) ? [{ type: 'stopSpeak' } as const] : []),
          )
      }

    case 'swipe': {
      const moved = { ...s, lastSwipeAt: at, soundBlockedUntil: at + SOUND_GUARD_MS }
      // 누르기와 밀기가 겹치면 소리를 내지 않는 쪽을 고른다
      if (screen.name === 'card' && screen.sound === 'arming') {
        return { state: { ...moved, screen: { ...screen, sound: 'off' } }, effects: [] }
      }
      if (at - s.lastSwipeAt < SWIPE_GAP_MS) return { state: moved, effects: [] }
      if (s.hidden) return { state: { ...moved, hidden: false, enteredAt: at }, effects: [] }
      const by = event.direction === 'next' ? 1 : -1
      const to = (screen: Screen): Step => ({ state: { ...moved, screen }, effects: [] })
      switch (screen.name) {
        case 'menu':
          return to(menu(clamp(screen.index + by, s.groups.length)))
        case 'list':
          return to({ ...screen, index: clamp(screen.index + by, s.groups[screen.group].phrases.length) })
        case 'card':
          return to({ ...screen, page: clamp(screen.page + by, event.pages) })
      }
    }

    case 'armed':
      return screen.name === 'card' && screen.sound === 'arming' && screen.speakId === event.speakId
        ? go({ ...screen, sound: 'starting' }, { type: 'speak', speakId: event.speakId, card: screen.card })
        : stay

    case 'speakStarted':
      return screen.name === 'card' && screen.sound === 'starting' && screen.speakId === event.speakId
        ? { state: { ...s, screen: { ...screen, sound: 'on' } }, effects: [] }
        : stay

    case 'spoken':
      return screen.name === 'card' && isReading(screen.sound) && screen.speakId === event.speakId
        ? go({ ...screen, sound: 'off', result: event.result })
        : stay

    case 'idle':
      return event.turn === s.turn && canHide(screen) ? { state: { ...s, hidden: true }, effects: [] } : stay

    case 'background':
      return screen.name === 'card' && screen.sound !== 'off'
        ? go({ ...screen, sound: 'off' }, { type: 'stopSpeak' })
        : stay
  }
}

/** 폰에 읽기를 맡긴 상태 */
const isReading = (sound: string) => sound === 'starting' || sound === 'on'
