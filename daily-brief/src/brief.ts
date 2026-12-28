// 네 곳에서 받은 것을 안경에 띄울 글로 만든다.
import { type CalendarEvent, nextOf, upcoming } from '../../next-event/src/events.ts'
import type { Job } from '../../ai-board/src/jobs.ts'
import type { Forecast } from '../../rain-alert/src/forecast.ts'
import { OLD_MS, summary } from '../../rain-alert/src/view.ts'
import type { Task } from '../../reminders/src/tasks.ts'
import { oneLine } from './text.ts'

/** off 쓰지 않는 것이라 줄을 뺀다. error 확인하지 못한 까닭이고, value가 있으면 이전 값이다 */
export type Part<T> = { value?: T; at?: number; off?: boolean; error?: string }
export type Brief = { weather: Part<Forecast>; events: Part<CalendarEvent[]>; tasks: Part<Task[]>; jobs: Part<Job[]> }
export type GlassesView = { status: string; body: string; hint: string; hintBright: boolean; focus?: number; paragraph?: boolean; labels?: string[] }

export const emptyBrief = (): Brief => ({ weather: {}, events: {}, tasks: {}, jobs: {} })

const WEEKDAY = '일월화수목금토'
const startOfDay = (t: number) => new Date(t).setHours(0, 0, 0, 0)
const clock = (t: number) => { const d = new Date(t); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }
const dayOf = (t: number, now: number) => {
  const days = Math.round((startOfDay(t) - startOfDay(now)) / 86_400_000)
  return days <= 0 ? '' : days === 1 ? '내일' : `${new Date(t).getMonth() + 1}/${new Date(t).getDate()}`
}

function until(ms: number): string {
  const minutes = Math.max(1, Math.ceil(ms / 60_000))
  const h = Math.floor(minutes / 60)
  return `${h ? `${h}시간` : ''}${h && minutes % 60 ? ' ' : ''}${minutes % 60 ? `${minutes % 60}분` : ''} 뒤`
}

function weatherText({ value, at, error }: Part<Forecast>, now: number): string {
  if (!value) return error === 'location' ? '위치 못 받음' : error ? '날씨 확인 못 함' : ''
  const s = summary(value, now)
  // 비 소식이 없으면 기온만 둔다.
  const rain = s.umbrella ? s.head.split('\n')[0] : ''
  return [`${Math.round(value.temp)}도`, rain, now - (at ?? now) >= OLD_MS ? '이전 예보' : ''].filter(Boolean).join(' · ')
}

export function eventLine({ value, off, error }: Part<CalendarEvent[]>, now: number): string {
  if (off) return ''
  if (!value) return error ? '일정 확인 못 함' : '일정 확인 중'
  const list = upcoming(value, now)
  // 다음 주의 일정이 오늘의 종일 일정이나 지금 하는 회의를 가리지 않게 오늘 것부터 고른다.
  const e = nextOf(list.filter((x) => x.start < startOfDay(now) + 86_400_000), now) ?? nextOf(list, now)
  if (!e) return '다가오는 일정 없음'
  const day = dayOf(e.start, now)
  if (e.allDay) return `${day || '오늘'} 종일 · ${e.title}`
  if (e.start <= now) return `지금 ~${clock(e.end)} · ${e.title}`
  // 남은 시간은 제목 앞에 둔다. 뒤에 두면 긴 제목에서 잘린다.
  return day ? `${day} ${clock(e.start)} · ${e.title}` : `${clock(e.start)} (${until(e.start - now)}) ${e.title}`
}

export function taskLine({ value, off, error }: Part<Task[]>, now: number): string {
  if (off) return ''
  if (!value) return error === 'permission' ? '맥에서 미리 알림 접근을 허용해 주세요' : error ? '할 일 확인 못 함' : '할 일 확인 중'
  // 내일 이후의 것만 뺀다. 말로 적은 것은 기한이 없다.
  const today = value.filter((t) => t.due === null || t.due < startOfDay(now) + 86_400_000)
  return today.length ? `할 일 ${today.length} · ${today[0].title}` : '오늘 할 일 없음'
}

export function jobLine({ value, off, error }: Part<Job[]>): string {
  if (off) return ''
  if (!value) return error ? 'AI 작업 확인 못 함' : 'AI 작업 확인 중'
  const waiting = value.filter((j) => j.state === 'waiting')
  const busy = value.filter((j) => j.state === 'busy').length
  if (waiting.length) return `AI 답 필요 ${waiting.length} · ${waiting[0].name}`
  return busy ? `AI 작업 중 ${busy}` : 'AI 답 기다리는 작업 없음'
}

export function glassesView(brief: Brief, now: number, paused: boolean): GlassesView {
  const date = new Date(now)
  const rows = [['일정', eventLine(brief.events, now)], ['할 일', taskLine(brief.tasks, now)], ['AI', jobLine(brief.jobs)]].filter(([, line]) => line)
  const lines = rows.map(([, line]) => line)
  const locals = [brief.events, brief.tasks, brief.jobs]
  const stale = locals.some((p) => p.error && p.value)
  const offline = locals.every((p) => p.error === 'offline')
  const at = Math.min(...locals.flatMap((p) => (p.value && p.at ? [p.at] : [])))
  // 화면이 멈추면 스스로 알릴 수 없어, 받은 시각을 늘 제목에 둔다. 아직 받은 것이 없으면 날짜를 둔다.
  const when = Number.isFinite(at) ? `${clock(at)} 기준` : `${date.getMonth() + 1}/${date.getDate()} (${WEEKDAY[date.getDay()]})`
  const status = [when, weatherText(brief.weather, now)].filter(Boolean).join(' · ')
  const hint = offline ? '내 서버에 연결되지 않습니다'
    : paused ? `멈춤 · ${when} · 누르면 새로`
      : stale ? `일부는 이전 내용 · ${when}`
        : ' '
  return { status: oneLine(status), body: lines.map(oneLine).join('\n') || "'다음 일정' 앱에 캘린더를 연결하면\n일정이 나옵니다", labels: rows.map(([label]) => label), focus: rows.length ? 0 : undefined, hint: oneLine(hint) || ' ', hintBright: offline || stale }
}
