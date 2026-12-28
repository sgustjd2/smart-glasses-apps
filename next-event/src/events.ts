// 서버와 화면이 함께 쓰는 일정 모양.
/** start와 end는 epoch ms. 종일 일정은 첫날 0시부터 마지막 날 다음 날 0시까지 */
export type CalendarEvent = { id: string; title: string; place: string; memo: string; start: number; end: number; allDay: boolean }
/** at 캘린더를 마지막으로 읽은 때. error 그 뒤의 읽기가 실패한 까닭 */
export type Agenda = { connected: boolean; at: number; events: CalendarEvent[]; error: string }

/** 끝나지 않은 일정. 종일 일정은 그날 시간이 정해진 일정 뒤에 둔다 */
export function upcoming(events: CalendarEvent[], now: number): CalendarEvent[] {
  const order = (e: CalendarEvent) => (e.allDay ? new Date(Math.max(e.start, now)).setHours(23, 59, 59, 999) : e.start)
  // 길이가 0인 일정은 시작하고 5분 동안 남긴다.
  return events.filter((e) => Math.max(e.end, e.start + 5 * 60_000) > now).sort((a, b) => order(a) - order(b))
}

/** 따로 고르지 않았을 때 보여 줄 일정: 아직 시작하지 않은 가장 가까운 것 */
export function nextOf(list: CalendarEvent[], now: number): CalendarEvent | undefined {
  return list.find((e) => !e.allDay && e.start > now) ?? list.find((e) => !e.allDay) ?? list[0]
}
