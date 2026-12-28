// 앱 흐름. SDK, 화면, 시계를 모른다. 이벤트를 받아 다음 상태와 할 일(effects)을 돌려준다.
import { ARM_MS, HIDE_AFTER_MS, SAY_MAX_MS, SCREEN_GUARD_MS, SOUND_GUARD_MS, SWIPE_GAP_MS, TALK_IDLE_MS } from './device.ts'
import type { Card, Group } from './phrases.ts'

/** 돌아갈 자리. 보는 동안 폰에서 문장 목록이 바뀌었으면 null */
type Origin = { group: number; index: number } | null

/**
 * untested: 앱을 연 뒤 소리가 난 적이 없고 이번에도 시작되지 않음. 폰에서 소리 시험을 하지 않았을 때다
 * blocked: 전에는 났지만 이번에 시작되지 않음. noVoice: 그 언어의 음성이 폰에 없음
 */
export type SpeakProblem = 'untested' | 'blocked' | 'noVoice' | 'failed'
export type SpeakEnd = SpeakProblem | 'done'

/**
 * listening: 상대 말을 듣는 중. speaking: 내 말을 녹음 중. converting: 옮기는 중. answer: 옮긴 말을 보여 줌(마이크 꺼짐)
 * heard: 상대가 한 말의 한국어 뜻. round: 주고받기 한 번의 번호. 지난 답을 가려낸다
 */
export type Talk = {
  name: 'talk'; phase: 'listening' | 'speaking' | 'converting' | 'answer'
  round: number; heard: string; said: Card | null; failed: 'quiet' | 'server' | null; page: number
}

export type Screen =
  | Talk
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
  /** 컴퓨터의 서버가 준비돼 첫 화면에 '대화하기'를 보이는지 */
  talk: boolean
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
  | { type: 'talk'; ready: boolean }
  | { type: 'heard'; round: number; ko: string }
  | { type: 'hearFailed'; round: number }
  | { type: 'said'; round: number; said: Card | null; failed?: 'quiet' | 'server' }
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
  | { type: 'idleTimer'; turn: number; ms: number }
  /** 마이크를 켜고 상대 말을 듣는다 */
  | { type: 'listen' }
  /** 마이크를 켜고 내 말을 모은다 */
  | { type: 'record' }
  /** 마이크를 끄고 모은 내 말을 옮긴다 */
  | { type: 'convert'; round: number }
  | { type: 'micOff' }
  | { type: 'exit' }

type Step = { state: State; effects: Effect[] }

export const initialState = (): State => ({
  groups: [], talk: false, screen: { name: 'menu', index: 0 }, hidden: false,
  enteredAt: 0, lastSwipeAt: -Infinity, soundBlockedUntil: 0, nextId: 1, turn: 0,
})

/** at: 뒤로 가지 않는 시계의 현재 시각(ms) */
export function step(s: State, event: Event, at: number): Step {
  const next = handle(s, event, at)
  const { state } = next
  // 문장 목록과 문장 화면만 숨긴다. 첫 화면과 읽는 화면은 비우지 않는다. 대화에서는 켜 둔 마이크를 끄는 시간을 잰다.
  const ms = canHide(state.screen) ? HIDE_AFTER_MS : micTime(state.screen)
  if (state === s || state.hidden || !ms) return next
  const turn = state.turn + 1
  return { state: { ...state, turn }, effects: [...next.effects, { type: 'idleTimer', turn, ms }] }
}

const micTime = (screen: Screen) => screen.name !== 'talk' ? 0
  : screen.phase === 'listening' ? TALK_IDLE_MS : screen.phase === 'speaking' ? SAY_MAX_MS : 0

const canHide = (screen: Screen) => screen.name === 'list' || (screen.name === 'card' && screen.sound === 'off')

const listening = (round: number): Talk =>
  ({ name: 'talk', phase: 'listening', round, heard: '', said: null, failed: null, page: 0 })

/** 첫 화면에서 '대화하기'가 있으면 문장 묶음은 한 칸 뒤에 있다 */
export const groupsFrom = (s: State) => (s.talk ? 1 : 0)

const clamp = (i: number, length: number) => Math.max(0, Math.min(i, length - 1))

function handle(s: State, event: Event, at: number): Step {
  const screen = s.screen
  const stay: Step = { state: s, effects: [] }
  const go = (to: Screen, ...effects: Effect[]): Step => ({ state: { ...s, screen: to, enteredAt: at }, effects })
  const wake: Step = { state: { ...s, hidden: false, enteredAt: at }, effects: [] }
  const menu = (index: number): Screen => ({ name: 'menu', index })
  const first = groupsFrom(s)
  const items = s.groups.length + first
  /** 다음 주고받기. 번호를 새로 받는다 */
  const listen = (): Step => {
    const { state, effects } = go(listening(s.nextId), { type: 'listen' })
    return { state: { ...state, nextId: s.nextId + 1 }, effects }
  }

  switch (event.type) {
    case 'library': {
      const state = { ...s, groups: event.groups }
      // 보고 있던 자리가 사라졌거나 달라졌을 수 있다. 문장을 보는 중에는 화면을 그대로 둔다.
      if (screen.name === 'menu') return { state: { ...state, screen: menu(clamp(screen.index, state.groups.length + first)) }, effects: [] }
      // 대화 중에 언어를 바꾸면 듣던 말이 섞이므로 첫 화면으로 간다
      if (screen.name === 'talk') return { state: { ...state, screen: menu(0), enteredAt: at }, effects: [{ type: 'micOff' }] }
      if (screen.name === 'list') return { state: { ...state, screen: menu(0), hidden: false, enteredAt: at }, effects: [] }
      return { state: { ...state, screen: { ...screen, origin: null } }, effects: [] }
    }

    case 'talk': {
      if (event.ready === s.talk) return stay
      const state = { ...s, talk: event.ready }
      if (screen.name !== 'menu') return { state, effects: [] }
      // 아직 밀지 않았으면 맨 위의 대화하기를 보여 준다. 바로 누른 것으로 마이크가 켜지지 않게 잠깐 무시한다
      if (event.ready && s.lastSwipeAt === -Infinity) return { state: { ...state, screen: menu(0), enteredAt: at }, effects: [] }
      // 보던 묶음을 그대로 가리키게 한 칸 옮긴다
      return { state: { ...state, screen: menu(clamp(screen.index + (event.ready ? 1 : -1), s.groups.length + groupsFrom(state))) }, effects: [] }
    }

    case 'heard':
      // 말하려고 누른 뒤에 도착해도 이번 주고받기의 것이면 보여 준다
      return screen.name === 'talk' && screen.round === event.round && event.ko
        ? { state: { ...s, screen: { ...screen, heard: event.ko, failed: screen.phase === 'answer' ? screen.failed : null, page: screen.phase === 'answer' ? screen.page : 0 } }, effects: [] }
        : stay

    case 'hearFailed':
      return screen.name === 'talk' && screen.round === event.round && screen.phase !== 'answer'
        ? { state: { ...s, screen: { ...screen, heard: '', failed: 'server', page: 0 } }, effects: [] }
        : stay

    case 'said':
      return screen.name === 'talk' && screen.phase === 'converting' && screen.round === event.round
        ? go({ ...screen, phase: 'answer', said: event.said, failed: event.said ? null : (event.failed ?? 'quiet'), page: 0 })
        : stay

    case 'press': {
      if (at < s.soundBlockedUntil && screen.name === 'card' && screen.sound === 'off') {
        // 잘못된 누르기가 이어지면 막는 시간도 이어진다
        return { state: { ...s, soundBlockedUntil: at + SOUND_GUARD_MS }, effects: [] }
      }
      if (s.hidden) return wake
      if (at - s.enteredAt < SCREEN_GUARD_MS || at - s.lastSwipeAt < SWIPE_GAP_MS) return stay
      switch (screen.name) {
        case 'menu':
          if (s.talk && screen.index === 0) return listen()
          return s.groups[screen.index - first] ? go({ name: 'list', group: screen.index - first, index: 0 }) : stay
        case 'talk':
          switch (screen.phase) {
            case 'listening':
              return go({ ...screen, phase: 'speaking', page: 0 }, { type: 'record' })
            case 'speaking':
              return go({ ...screen, phase: 'converting' }, { type: 'convert', round: screen.round })
            case 'converting':
              return stay
            case 'answer':
              return listen()
          }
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
          return go(menu(screen.group + first))
        case 'talk':
          return go(menu(0), { type: 'micOff' })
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
          return to(menu(clamp(screen.index + by, items)))
        case 'talk':
          return to({ ...screen, page: clamp(screen.page + by, event.pages) })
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
      if (event.turn !== s.turn) return stay
      if (screen.name === 'talk' && screen.phase === 'listening') return go(menu(0), { type: 'micOff' })
      if (screen.name === 'talk' && screen.phase === 'speaking') return go({ ...screen, phase: 'converting' }, { type: 'convert', round: screen.round })
      return canHide(screen) ? { state: { ...s, hidden: true }, effects: [] } : stay

    case 'background':
      if (screen.name === 'talk') return go(menu(0), { type: 'micOff' })
      return screen.name === 'card' && screen.sound !== 'off'
        ? go({ ...screen, sound: 'off' }, { type: 'stopSpeak' })
        : stay
  }
}

/** 폰에 읽기를 맡긴 상태 */
const isReading = (sound: string) => sound === 'starting' || sound === 'on'
