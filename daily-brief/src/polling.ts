// 언제 새로 받을지 정한다. 오래 쓰지 않으면 멈춘다.

/** 일정, 할 일, AI 작업 */
export const POLL_MS = 60_000
export const WEATHER_MS = 10 * 60_000
export const NEWS_MS = 5 * 60_000
/** 누르기로 새로 받는 가장 짧은 간격 */
export const TAP_GAP_MS = 5000
/** 조작이 없으면 이만큼 지나 멈춘다 */
export const IDLE_MS = 10 * 60_000

export const isPaused = (now: number, touchedAt: number) => now - touchedAt >= IDLE_MS

/** asked 마지막으로 요청한 때 */
export function shouldAsk(now: number, asked: number | undefined, every: number, touchedAt: number, tapped: boolean): boolean {
  if (asked === undefined) return true
  if (tapped) return now - asked >= TAP_GAP_MS
  return !isPaused(now, touchedAt) && now - asked >= every
}
