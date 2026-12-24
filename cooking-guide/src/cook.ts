// 저장한 레시피, 보고 있는 장, 타이머. SDK와 화면을 모르며, 현재 시각(now)은 항상 밖에서 받는다.
import type { Recipe } from './recipe.ts'
import { pagesOf } from './text.ts'

/** 글을 그대로 저장하고, 열 때마다 다시 읽는다 */
export type SavedRecipe = { id: number; name: string; text: string }
export type Timer = {
  /** 단계 번호(1부터)와 그 단계 안의 순서 */
  step: number
  order: number
  seconds: number
  endAt: number
  /** 끝난 것을 확인했다 */
  seen: boolean
}
export type AppState = {
  recipes: SavedRecipe[]
  current: number | null
  card: number
  timers: Timer[]
  /** 마지막으로 조작한 시각 */
  touchedAt: number
}
/** 안경의 한 장. step 0은 재료다 */
export type Card = { step: number; page: number; pages: number; body: string }

/** 이만큼 쓰지 않았으면 요리가 끝난 것으로 보고 처음부터 연다 */
const FORGET_MS = 6 * 3600_000

export const emptyState = (): AppState => ({ recipes: [], current: null, card: 0, timers: [], touchedAt: 0 })

export function parseState(raw: string, now: number): AppState {
  if (!raw) return emptyState()
  const v = JSON.parse(raw) as AppState
  if (!Array.isArray(v.recipes) || !Array.isArray(v.timers)) throw new Error('저장된 내용을 읽을 수 없음')
  const lastEnd = Math.max(v.touchedAt, ...v.timers.map((t) => t.endAt))
  return now - lastEnd > FORGET_MS ? { ...v, card: 0, timers: [] } : v
}

export function cardsOf(recipe: Recipe): Card[] {
  const cards = (step: number, text: string) =>
    pagesOf(text).map((body, page, all) => ({ step, page, pages: all.length, body }))
  return [...cards(0, recipe.ingredients.join('\n')), ...recipe.steps.flatMap((s, i) => cards(i + 1, s.text))]
}

/** 아직 확인하지 않은 타이머. 먼저 끝나는 순서 */
export const activeTimers = (s: AppState) => s.timers.filter((t) => !t.seen).sort((a, b) => a.endAt - b.endAt)
export const alarms = (s: AppState, now: number) => activeTimers(s).filter((t) => t.endAt <= now)

/** 이 단계에서 누르면 켜질 타이머. 도는 것이 있으면 다음 순서, 모두 끝났으면 처음부터 다시 */
export function readyTimer(s: AppState, recipe: Recipe, step: number): { order: number; again: boolean } | null {
  const all = recipe.steps[step - 1]?.timers ?? []
  if (!all.length) return null
  const mine = s.timers.filter((t) => t.step === step)
  const order = all.findIndex((_, i) => !mine.some((t) => t.order === i))
  if (order >= 0) return { order, again: false }
  return mine.every((t) => t.seen) ? { order: 0, again: true } : null
}

export function move(s: AppState, cards: Card[], by: 1 | -1, now: number): AppState {
  const card = Math.min(Math.max(s.card + by, 0), cards.length - 1)
  return card === s.card || !cards.length ? s : { ...s, card, touchedAt: now }
}

export function confirmAlarm(s: AppState, timer: Timer, now: number): AppState {
  return { ...s, timers: s.timers.map((t) => (t === timer ? { ...t, seen: true } : t)), touchedAt: now }
}

export function startTimer(s: AppState, recipe: Recipe, step: number, now: number): AppState {
  const ready = readyTimer(s, recipe, step)
  if (!ready) return s
  const { seconds } = recipe.steps[step - 1].timers[ready.order]
  const rest = ready.again ? s.timers.filter((t) => t.step !== step) : s.timers
  return { ...s, timers: [...rest, { step, order: ready.order, seconds, endAt: now + seconds * 1000, seen: false }], touchedAt: now }
}

/** 취소한 타이머는 켜지 않은 것으로 돌아간다 */
export const cancelTimer = (s: AppState, timer: Timer): AppState => ({ ...s, timers: s.timers.filter((t) => t !== timer) })
export const restart = (s: AppState): AppState => ({ ...s, card: 0, timers: [] })

export function saveRecipe(s: AppState, id: number | null, name: string, text: string): AppState {
  if (id !== null) {
    const recipes = s.recipes.map((r) => (r.id === id ? { id, name, text } : r))
    return id === s.current ? restart({ ...s, recipes }) : { ...s, recipes }
  }
  const next = Math.max(0, ...s.recipes.map((r) => r.id)) + 1
  const recipes = [...s.recipes, { id: next, name, text }]
  // 요리 중이면 보던 레시피를 바꾸지 않는다.
  return activeTimers(s).length ? { ...s, recipes } : restart({ ...s, recipes, current: next })
}
export const chooseRecipe = (s: AppState, id: number): AppState => (id === s.current ? s : restart({ ...s, current: id }))
export function deleteRecipe(s: AppState, id: number): AppState {
  const recipes = s.recipes.filter((r) => r.id !== id)
  return id === s.current ? restart({ ...s, recipes, current: recipes[0]?.id ?? null }) : { ...s, recipes }
}
