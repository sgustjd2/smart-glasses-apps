// 캘린더 파일(iCalendar)에서 기간 안의 일정을 뽑는다.
import ICAL from 'ical.js'
import type { CalendarEvent } from '../src/events.ts'

const MEMO_MAX = 1000
/** 끝이 없는 반복을 여기서 멈춘다. 매일 일정 270년 치 */
const REPEAT_MAX = 100_000
const EVENTS_MAX = 50

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', '#39': "'" }
export function cleanMemo(raw: string): string {
  return raw
    // 화상 회의 안내 덩어리
    .replace(/-::~:~[\s\S]*?(?:-::~:~[^\n]*::-|$)/g, '')
    .replace(/<(?:br|\/p|\/li|\/div)[^>]*>/gi, '\n').replace(/<[a-z\/][^>]*>/gi, '')
    .replace(/&(amp|lt|gt|quot|nbsp|#39);/g, (_, name) => ENTITIES[name])
    .replace(/[^\S\n]+/g, ' ').replace(/ ?\n[ \n]*/g, '\n').trim().slice(0, MEMO_MAX)
}

/** from부터 to 사이에 걸친 일정. 캘린더 파일이 아니면 던진다 */
export function eventsIn(ics: string, from: number, to: number): CalendarEvent[] {
  const calendar = new ICAL.Component(ICAL.parse(ics))
  if (calendar.name !== 'vcalendar') throw new Error('캘린더 파일이 아님')
  // 반복에서 한 번만 바꾼 일정은 따로 다룬다. 다른 날로 옮긴 것도 빠지지 않는다.
  const all = calendar.getAllSubcomponents('vevent').map((c) => new ICAL.Event(c, { exceptions: [] }))
  const changed = new Set(all.filter((e) => e.isRecurrenceException()).map((e) => `${e.uid} ${e.recurrenceId.toUnixTime()}`))
  const found: CalendarEvent[] = []

  for (const event of all) {
    if (!event.startDate) continue
    const allDay = event.startDate.isDate
    const length = event.endDate.toJSDate().getTime() - event.startDate.toJSDate().getTime()
    const cancelled = String(event.component.getFirstPropertyValue('status') ?? '').toUpperCase() === 'CANCELLED'
    const add = (start: number) => {
      const end = start + length
      if (cancelled || start >= to || (end <= from && start < from)) return
      found.push({
        id: `${event.uid} ${start}`, title: (event.summary ?? '').trim() || '제목 없음', place: (event.location ?? '').trim(),
        memo: cleanMemo(event.description ?? ''), start, end, allDay,
      })
    }
    if (!event.isRecurring() || event.isRecurrenceException()) {
      add(event.startDate.toJSDate().getTime())
      continue
    }
    const times = event.iterator()
    for (let i = 0, time = times.next(); time && i < REPEAT_MAX; i++, time = times.next()) {
      const start = time.toJSDate().getTime()
      if (start >= to) break
      if (!changed.has(`${event.uid} ${time.toUnixTime()}`)) add(start)
    }
  }
  return found.sort((a, b) => a.start - b.start).slice(0, EVENTS_MAX)
}
