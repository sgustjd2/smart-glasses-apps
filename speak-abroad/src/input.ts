// Even 앱이 보낸 이벤트를 조작으로 바꾼다. 안경 터치와 반지는 같은 이벤트를 쓰므로 출처(eventSource)를 가리지 않는다.
import { type EvenHubEvent, OsEventTypeList } from '@evenrealities/even_hub_sdk'

export type Input = 'press' | 'doublePress' | 'next' | 'prev' | 'foreground' | 'background'

export function toInput(event: EvenHubEvent): Input | null {
  const envelope = event.sysEvent ?? event.textEvent
  if (!envelope) return null
  // 누르기(0)는 값이 비어서 온다.
  switch (envelope.eventType ?? OsEventTypeList.CLICK_EVENT) {
    case OsEventTypeList.CLICK_EVENT:
      return 'press'
    case OsEventTypeList.DOUBLE_CLICK_EVENT:
      return 'doublePress'
    case OsEventTypeList.SCROLL_BOTTOM_EVENT:
      return 'next'
    case OsEventTypeList.SCROLL_TOP_EVENT:
      return 'prev'
    case OsEventTypeList.FOREGROUND_ENTER_EVENT:
      return 'foreground'
    case OsEventTypeList.FOREGROUND_EXIT_EVENT:
    case OsEventTypeList.ABNORMAL_EXIT_EVENT:
    case OsEventTypeList.SYSTEM_EXIT_EVENT:
      return 'background'
    default:
      return null
  }
}
