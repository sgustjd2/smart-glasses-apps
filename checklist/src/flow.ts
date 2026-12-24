// 안경과 반지의 조작 규칙
import { DOUBLE_TAP_MS } from './device.ts'
import type { Action } from './input.ts'
import type { Entry } from './lists.ts'

/** at 뒤로 아직 챙기지 않은 첫 번째. 끝까지 없으면 처음부터 찾는다. 모두 챙겼으면 목록의 길이 */
export function nextLeft(items: Entry[], at: number): number {
  for (let n = 1; n <= items.length; n++) {
    const i = (at + n) % items.length
    if (!items[i].done) return i
  }
  return items.length
}
/** 보고 있는 자리. 폰에서 목록이 바뀌었을 수 있다. 정해지지 않았으면 처음 남은 것 */
export const placeOf = (items: Entry[], at: number | null) => (at !== null && at < items.length ? at : nextLeft(items, -1))

/** mark가 있으면 그 자리의 표시를 바꾼다 */
export type Step = { at: number | null; mark?: { i: number; done: boolean } }

export function createFlow() {
  /** 방금 누른 것. 두 번 누르기의 앞부분이었으면 되돌린다 */
  let tapped: { i: number; was: boolean; item: Entry } | null = null
  let tappedAt = -Infinity

  return (items: Entry[], at: number | null, action: Action, now: number): Step => {
    const i = placeOf(items, at)
    if (action === 'exit') {
      const undo = tapped
      tapped = null
      const same = undo && items[undo.i]?.text === undo.item.text
      return same && now - tappedAt < DOUBLE_TAP_MS ? { at: undo.i, mark: { i: undo.i, done: undo.was } } : { at }
    }
    if (action === 'refresh' || !items.length) return { at }
    if (action === 'tap') {
      // 겹쳐 온 누르기로 다음 것까지 챙긴 것이 되지 않게 한다.
      if (now - tappedAt < DOUBLE_TAP_MS || i >= items.length) return { at }
      const was = items[i].done
      tapped = { i, was, item: items[i] }
      tappedAt = now
      const after = items.map((e, n) => (n === i ? { ...e, done: !was } : e))
      return { at: was ? i : nextLeft(after, i), mark: { i, done: !was } }
    }
    tapped = null
    // 위로 밀면 챙긴 것도 보여서 되돌릴 수 있다. 아래로 밀면 남은 것만 본다.
    if (action === 'prev') return { at: Math.max(i - 1, 0) }
    return { at: nextLeft(items, i) }
  }
}
