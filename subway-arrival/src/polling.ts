// 언제 새로 받을지 정한다. 지하철 정보의 하루 한도를 아끼려고 오래 쓰지 않으면 멈춘다.

export const POLL_MS = 30_000
/** 누르기로 새로 받는 가장 짧은 간격 */
export const TAP_GAP_MS = 5000
/** 조작이 없으면 이만큼 지나 멈춘다 */
export const IDLE_MS = 15 * 60_000

export const isPaused = (now: number, touchedAt: number) => now - touchedAt >= IDLE_MS

/** asked 이 정류장에 마지막으로 요청한 때 */
export function shouldAsk(now: number, asked: number | undefined, touchedAt: number, tapped: boolean): boolean {
  if (asked === undefined) return true
  if (tapped) return now - asked >= TAP_GAP_MS
  return !isPaused(now, touchedAt) && now - asked >= POLL_MS
}
