// 안경과 반지의 조작 규칙
import type { Action } from './input.ts'
import { grade, reveal, type State } from './study.ts'

const DOUBLE_TAP_MS = 500

export function createFlow() {
  /** 방금 바꾸기 전의 상태. tap은 누르기로 바꾼 것 */
  let last: { before: State; after: State; at: number; tap: boolean } | null = null
  return (s: State, action: Action, now: number, day: number): State => {
    // 다른 까닭으로 바뀌었으면 되돌리지 않는다.
    const undo = last?.after === s ? last : null
    if (action === 'refresh') return s
    if (action === 'exit') { last = null; return undo?.tap && now - undo.at < DOUBLE_TAP_MS ? undo.before : s }
    if (action === 'prev') { last = null; return undo ? undo.before : s }
    const after = s.open ? grade(s, action === 'tap', day) : reveal(s)
    if (after !== s) last = { before: s, after, at: now, tap: action === 'tap' }
    return after
  }
}
