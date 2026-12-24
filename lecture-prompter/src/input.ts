import { type EvenHubEvent, OsEventTypeList } from '@evenrealities/even_hub_sdk'

export type Action = 'toggle' | 'next' | 'previous' | 'exit' | 'resume' | 'closed'

const ACTIONS: Partial<Record<OsEventTypeList, Action>> = {
  [OsEventTypeList.CLICK_EVENT]: 'toggle',
  [OsEventTypeList.SCROLL_BOTTOM_EVENT]: 'next',
  [OsEventTypeList.SCROLL_TOP_EVENT]: 'previous',
  [OsEventTypeList.DOUBLE_CLICK_EVENT]: 'exit',
  [OsEventTypeList.FOREGROUND_ENTER_EVENT]: 'resume',
  [OsEventTypeList.SYSTEM_EXIT_EVENT]: 'closed',
  [OsEventTypeList.ABNORMAL_EXIT_EVENT]: 'closed',
}

/** 안경 터치와 R1 반지는 같은 이벤트를 보낸다. 어디서 왔는지(eventSource)는 일부러 보지 않는다. */
export function actionOf(event: EvenHubEvent): Action | undefined {
  const envelope = event.sysEvent ?? event.textEvent
  // 누르기(0)는 값이 비어서 온다. 이벤트 객체가 있을 때만 누르기로 본다.
  return envelope && ACTIONS[envelope.eventType ?? OsEventTypeList.CLICK_EVENT]
}
