// 안경 이벤트를 앱의 조작으로 바꾼다.
import type { EvenHubEvent } from '@evenrealities/even_hub_sdk'

export type Input = 'press' | 'back' | 'up' | 'down' | 'enter'

// SDK의 OsEventTypeList 값
const INPUTS: Record<number, Input> = { 0: 'press', 1: 'up', 2: 'down', 3: 'back', 4: 'enter' }

/** 안경 터치와 R1 반지는 같은 이벤트를 보낸다. 똑같이 다루려고 eventSource를 보지 않는다 */
export function inputOf(event: EvenHubEvent): Input | null {
  const envelope = event.sysEvent ?? event.textEvent
  // 누르기(0)는 값이 비어서 온다.
  return envelope ? (INPUTS[envelope.eventType ?? 0] ?? null) : null
}
