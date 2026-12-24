// 안경과 반지의 조작 규칙. 합계에는 사용자가 확인하고 누른 것만 더한다.
import { addItem, type Cart } from './cart.ts'
import { CHOOSE_GUARD_MS, DOUBLE_TAP_MS } from './device.ts'
import type { Action } from './input.ts'
import type { Entry } from './price.ts'

export type Phase =
  | { at: 'list'; page: number }
  | { at: 'listen'; since: number }
  | { at: 'think' }
  /** at이 후보 수와 같으면 '담지 않기' */
  | { at: 'choose'; entries: Entry[]; pick: number; since: number }
  | { at: 'note'; text: string }
export type Voice = 'none' | 'loading' | 'ready'
export type Flow = { cart: Cart; phase: Phase; voice: Voice }

export const HOME: Phase = { at: 'list', page: 0 }
const note = (text: string): Phase => ({ at: 'note', text })

export function createFlow() {
  let beforeTap: Cart | null = null
  let tappedAt = -Infinity

  return (f: Flow, action: Action, pages: number, now: number): Flow => {
    const { cart, phase } = f
    if (action === 'exit') {
      // 두 번 누르기 앞에 온 한 번 누르기가 담은 물건을 되돌린다.
      return { ...f, phase: HOME, cart: beforeTap && now - tappedAt < DOUBLE_TAP_MS ? beforeTap : cart }
    }
    if (action === 'refresh' || action === 'closed') return phase.at === 'listen' ? { ...f, phase: HOME } : f
    if (action === 'tap') {
      if (now - tappedAt < DOUBLE_TAP_MS) return f
      // 듣기를 끝내려고 누른 것이 막 뜬 첫 금액을 담지 않게 한다.
      if (phase.at === 'choose' && now - phase.since < CHOOSE_GUARD_MS) return f
      tappedAt = now
      beforeTap = cart
      if (phase.at === 'think') return f
      if (phase.at === 'listen') return { ...f, phase: { at: 'think' } }
      if (phase.at === 'choose') {
        const entry = phase.entries[phase.pick]
        return { ...f, phase: HOME, cart: entry ? addItem(cart, entry) : cart }
      }
      if (f.voice === 'ready') return { ...f, phase: { at: 'listen', since: now } }
      return { ...f, phase: note(f.voice === 'loading' ? '음성 인식을 준비하고 있습니다\n잠시 뒤 다시 눌러 주세요' : '폰에서 상품과 가격을 적거나\n음성 인식을 켜 주세요') }
    }
    const by = action === 'next' ? 1 : -1
    if (phase.at === 'choose') return { ...f, phase: { ...phase, pick: Math.min(Math.max(phase.pick + by, 0), phase.entries.length) } }
    if (phase.at === 'list') return { ...f, phase: { at: 'list', page: Math.min(Math.max(phase.page + by, 0), pages - 1) } }
    return phase.at === 'note' ? { ...f, phase: HOME } : f
  }
}

export function heard(f: Flow, entries: Entry[], now: number): Flow {
  if (f.phase.at !== 'think') return f
  return { ...f, phase: entries.length ? { at: 'choose', entries, pick: 0, since: now } : note('가격을 알아듣지 못했습니다\n상품 이름과 가격을 이어서 말해 주세요') }
}
export const failed = (f: Flow, text: string): Flow => (f.phase.at === 'think' || f.phase.at === 'listen' ? { ...f, phase: note(text) } : f)
