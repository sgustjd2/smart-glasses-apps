// 안경 다리와 R1 반지의 조작을 앱 동작으로 바꾼다. 어디서 눌렀는지(eventSource)는 구분하지 않는다.
import { type EvenHubEvent, OsEventTypeList } from '@evenrealities/even_hub_sdk'
import { SWIPE_GAP_MS, TAP_GUARD_MS } from './device.ts'

export type Action = 'tap' | 'next' | 'prev' | 'exit' | 'refresh' | 'closed'

export function actionOf(event: EvenHubEvent): Action | null {
  const envelope = event.sysEvent ?? event.textEvent
  if (!envelope) return null
  // 누르기(0)는 값이 비어서 온다.
  switch (envelope.eventType ?? OsEventTypeList.CLICK_EVENT) {
    case OsEventTypeList.CLICK_EVENT: return 'tap'
    case OsEventTypeList.SCROLL_BOTTOM_EVENT: return 'next'
    case OsEventTypeList.SCROLL_TOP_EVENT: return 'prev'
    case OsEventTypeList.DOUBLE_CLICK_EVENT: return 'exit'
    case OsEventTypeList.FOREGROUND_ENTER_EVENT: return 'refresh'
    case OsEventTypeList.ABNORMAL_EXIT_EVENT:
    case OsEventTypeList.SYSTEM_EXIT_EVENT: return 'closed'
    default: return null
  }
}

/** 받아들일 동작이면 true. 겹친 밀기와 밀기 직후의 누르기를 거른다 */
export function createInputFilter() {
  let lastSwipe = -Infinity
  return (action: Action, now: number): boolean => {
    const sinceSwipe = Math.abs(now - lastSwipe)
    if (action === 'next' || action === 'prev') {
      lastSwipe = now
      return sinceSwipe >= SWIPE_GAP_MS
    }
    return action !== 'tap' || sinceSwipe >= TAP_GUARD_MS
  }
}
