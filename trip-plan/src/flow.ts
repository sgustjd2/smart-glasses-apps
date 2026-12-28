// 안경과 반지의 조작 규칙
import { RETURN_MS } from './device.ts'
import type { Action } from './input.ts'

/** index가 null이면 지금 일정을 따라간다. page가 null이 아니면 자세히 보는 중이다 */
export type Look = { index: number | null; page: number | null; touchedAt: number }
export const FOLLOW: Look = { index: null, page: null, touchedAt: 0 }

/** focus 지금 일정, count 일정 수, pages 보고 있는 일정의 장 수, more 평소 화면에 다 못 띄운 것이 있는지 */
export function act(look: Look, action: Action, focus: number, count: number, pages: number, now: number, more = pages > 1): Look {
  if (action === 'exit' || action === 'refresh' || !count) return FOLLOW
  const index = look.index ?? focus
  const by = action === 'next' ? 1 : -1
  if (action === 'tap') {
    if (look.page !== null) return { index, page: null, touchedAt: now }
    return more ? { index, page: 0, touchedAt: now } : look
  }
  if (look.page !== null) return { index, page: Math.min(Math.max(look.page + by, 0), pages - 1), touchedAt: now }
  return { index: Math.min(Math.max(index + by, 0), count - 1), page: null, touchedAt: now }
}
/** 한동안 조작이 없으면 지금 일정으로 돌아간다 */
export const settle = (look: Look, now: number): Look => (look.index !== null && Math.abs(now - look.touchedAt) >= RETURN_MS ? FOLLOW : look)
