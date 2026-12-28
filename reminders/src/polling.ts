// 언제 목록을 다시 받을지 정한다. 배터리를 아끼려고 오래 쓰지 않으면 멈춘다.

export const POLL_MS = 60_000
/** 누르기로 새로 묻는 가장 짧은 간격 */
export const TAP_GAP_MS = 5000
/** 조작이 없으면 이만큼 지나 멈춘다 */
export const IDLE_MS = 10 * 60_000

export const isPaused = (now: number, touchedAt: number) => now - touchedAt >= IDLE_MS

/** asked 마지막으로 물은 때 */
export function shouldAsk(now: number, asked: number | undefined, touchedAt: number, tapped: boolean): boolean {
  if (asked === undefined) return true
  if (tapped) return now - asked >= TAP_GAP_MS
  return !isPaused(now, touchedAt) && now - asked >= POLL_MS
}
