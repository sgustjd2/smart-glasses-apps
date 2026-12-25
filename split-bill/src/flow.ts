// 안경과 반지의 조작 규칙
import { type Bill, nextUnit, withPeople } from './bill.ts'
import type { Action } from './input.ts'

const DOUBLE_TAP_MS = 500

export function createFlow() {
  /** 방금 누르기 전의 단위. 두 번 누르기의 앞부분이었으면 되돌린다 */
  let before: { unit: number; at: number } | null = null
  return (b: Bill, action: Action, now: number): Bill => {
    if (!b.total) return b
    const undo = before
    before = null
    if (action === 'exit') return undo && now - undo.at < DOUBLE_TAP_MS ? { ...b, unit: undo.unit } : b
    if (action === 'tap') { before = { unit: b.unit, at: now }; return nextUnit(b) }
    if (action === 'prev') return withPeople(b, b.people + 1)
    if (action === 'next') return withPeople(b, b.people - 1)
    return b
  }
}
