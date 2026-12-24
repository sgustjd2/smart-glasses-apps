// 안경과 반지의 조작 규칙
import { type AppState, type Card, alarms, confirmAlarm, move, startTimer } from './cook.ts'
import { ALARM_GUARD_MS, DOUBLE_TAP_MS } from './device.ts'
import type { Action } from './input.ts'
import type { Recipe } from './recipe.ts'

export function createControl() {
  let beforeTap: AppState | null = null
  let tappedAt = -Infinity
  let closedAt = -Infinity

  return (s: AppState, recipe: Recipe | null, cards: Card[], action: Action, now: number): AppState => {
    if (action === 'exit') {
      // 두 번 누르기 앞에 온 한 번 누르기가 켠 타이머나 닫은 알림을 되돌린다.
      return beforeTap && now - tappedAt < DOUBLE_TAP_MS ? beforeTap : s
    }
    if (action === 'refresh' || !recipe) return s
    // 겹쳐 온 누르기는 버린다. 앞선 누르기를 되돌릴 수 있게 기억은 그대로 둔다.
    if (action === 'tap' && now - tappedAt < DOUBLE_TAP_MS) return s
    beforeTap = null
    if (now - closedAt < ALARM_GUARD_MS) return s
    const [alarm] = alarms(s, now)
    let next: AppState
    if (alarm) {
      // 알림이 떠 있으면 어떤 조작이든 알림만 닫는다. 장을 넘기거나 새 타이머를 켜지 않는다.
      if (now - alarm.endAt < ALARM_GUARD_MS) return s
      closedAt = now
      next = confirmAlarm(s, alarm, now)
    } else if (action === 'tap') next = startTimer(s, recipe, cards[s.card]?.step ?? 0, now)
    else return move(s, cards, action === 'next' ? 1 : -1, now)
    if (action === 'tap') [beforeTap, tappedAt] = [s, now]
    return next
  }
}
