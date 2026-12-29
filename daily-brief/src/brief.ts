// 다섯 곳에서 받은 것을 안경에 띄울 글로 만든다.
import { getTextWidth } from '@evenrealities/pretext'
import type { Box, Layout, Pic } from './scene.ts'
import { type CalendarEvent, nextOf, upcoming } from '../../next-event/src/events.ts'
import { needsMask, worstOf } from '../../rain-alert/src/air.ts'
import type { Headline } from '../../news-headlines/src/news.ts'
import type { Job } from '../../ai-board/src/jobs.ts'
import type { Forecast } from '../../rain-alert/src/forecast.ts'
import { OLD_MS, summary } from '../../rain-alert/src/view.ts'
import type { Task } from '../../reminders/src/tasks.ts'
import { oneLine } from './text.ts'

/** off 쓰지 않는 것이라 줄을 뺀다. error 확인하지 못한 까닭이고, value가 있으면 이전 값이다 */
export type Part<T> = { value?: T; at?: number; off?: boolean; error?: string }
export type Brief = { weather: Part<Forecast>; events: Part<CalendarEvent[]>; tasks: Part<Task[]>; jobs: Part<Job[]>; news: Part<Headline[]> }
export type GlassesView = { status: string; body: string; hint: string; hintBright: boolean; focus?: number; paragraph?: boolean; labels?: string[]; layout?: Layout; phone?: Summary }
/** 폰 화면이 안경과 같은 내용을 나눠 그릴 때 쓰는 값 */
export type Summary = { asOf: string; weather: string; next?: { big: string; when: string; title: string }; news: string }

export const emptyBrief = (): Brief => ({ weather: {}, events: {}, tasks: {}, jobs: {}, news: {} })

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
  // 먼지는 비처럼 챙길 것이 있을 때만 적는다.
  const dust = needsMask(value.air) ? `먼지 ${worstOf(value.air!)}` : ''
  return [`${Math.round(value.temp)}도`, rain, dust, now - (at ?? now) >= OLD_MS ? '이전 예보' : ''].filter(Boolean).join(' · ')
}

function pickEvent(events: CalendarEvent[], now: number): CalendarEvent | undefined {
  const list = upcoming(events, now)
  // 다음 주의 일정이 오늘의 종일 일정이나 지금 하는 회의를 가리지 않게 오늘 것부터 고른다.
  return nextOf(list.filter((x) => x.start < startOfDay(now) + 86_400_000), now) ?? nextOf(list, now)
}

export function eventLine({ value, off, error }: Part<CalendarEvent[]>, now: number): string {
  if (off) return ''
  if (!value) return error ? '일정 확인 못 함' : '일정 확인 중'
  const e = pickEvent(value, now)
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

/** 첫 기사의 제목. 받지 못했으면 줄을 뺀다. 오래된 제목을 새것처럼 보이지 않게 이전 값도 쓰지 않는다 */
export const headline = ({ value, error }: Part<Headline[]>) => (error ? '' : value?.[0]?.title ?? '')
const newsLine = (part: Part<Headline[]>) => (headline(part) ? `뉴스 · ${headline(part)}` : '')

/** 상자 폭에 맞게 자른다 */
const fitIn = (text: string, width: number) => {
  const line = oneLine(text)
  if (getTextWidth(line) <= width) return line
  const chars = [...line.replace(/…$/, '')]
  while (chars.length && getTextWidth(`${chars.join('')}…`) > width) chars.pop()
  return `${chars.join('')}…`
}

const bigText = (e: CalendarEvent, now: number) => (e.allDay ? '종일' : e.start <= now ? '지금' : clock(e.start))

/** 시작 시각(지금·종일)을 크게. 남은 시간이나 날짜, 제목은 옆의 글에 둔다 */
function timePic(e: CalendarEvent, now: number): Pic {
  const big = bigText(e, now)
  return { x: 8, y: 48, w: 264, h: 96, ops: [['text', big, 4, 78, e.allDay || e.start <= now ? 72 : 88, '#fff', 'left', 260]] }
}

function whenText(e: CalendarEvent, now: number): string {
  const day = dayOf(e.start, now)
  if (e.allDay) return day || '오늘'
  if (e.start <= now) return `~${clock(e.end)}까지`
  return day || until(e.start - now)
}

/** '할 일 3 · 제목'은 두 줄로 나눈다. 한 줄짜리는 이름과 상태로 나눈다 */
function cardText(line: string, label: string): string {
  if (line === '맥에서 미리 알림 접근을 허용해 주세요') return '맥에서 미리 알림\n접근을 허용해 주세요'
  const at = line.indexOf(' · ')
  if (at >= 0) return `${fitIn(line.slice(0, at), 260)}\n${fitIn(line.slice(at + 3), 260)}`
  const rest = line.replace(`오늘 ${label} `, '오늘 ').replace(`${label} `, '')
  return `${label}\n${fitIn(rest, 260)}`
}

/** 위에 큰 다음 일정, 가운데에 할 일과 AI 테두리 상자, 맨 아래에 뉴스 한 줄 */
function sceneOf(brief: Brief, e: CalendarEvent, title: string, bright: boolean, now: number): Layout {
  const cards = [['할 일', taskLine(brief.tasks, now)], ['AI', jobLine(brief.jobs)]].filter(([, line]) => line)
  return {
    key: `brief|${e.id}|${e.start}`,
    boxes: [
      { x: 8, y: 4, w: 560, h: 35, text: fitIn(title, 548), color: bright ? 4 : 2 },
      { x: 280, y: 64, w: 292, h: 62, text: `${fitIn(whenText(e, now), 280)}\n${fitIn(e.title, 280)}` },
      ...cards.map(([label, line], i): Box => ({ x: 8 + i * 284, y: 168, w: cards.length > 1 ? 276 : 560, h: 72, text: cardText(line, label), border: 1 })),
      ...(headline(brief.news) ? [{ x: 8, y: 250, w: 560, h: 35, text: fitIn(newsLine(brief.news), 548), color: 2 }] : []),
    ],
    pics: [timePic(e, now)],
  }
}

export function glassesView(brief: Brief, now: number, paused: boolean): GlassesView {
  const date = new Date(now)
  const rows = [['일정', eventLine(brief.events, now)], ['할 일', taskLine(brief.tasks, now)], ['AI', jobLine(brief.jobs)], ['뉴스', newsLine(brief.news)]].filter(([, line]) => line)
  const lines = rows.map(([, line]) => line)
  const locals = [brief.events, brief.tasks, brief.jobs]
  const stale = locals.some((p) => p.error && p.value)
  const offline = locals.every((p) => p.error === 'offline')
  const at = Math.min(...locals.flatMap((p) => (p.value && p.at ? [p.at] : [])))
  // 화면이 멈추면 스스로 알릴 수 없어, 받은 시각을 늘 제목에 둔다. 아직 받은 것이 없으면 날짜를 둔다.
  const when = Number.isFinite(at) ? `${clock(at)} 기준` : `${date.getMonth() + 1}/${date.getDate()} (${WEEKDAY[date.getDay()]})`
  const weather = weatherText(brief.weather, now)
  const status = [when, weather].filter(Boolean).join(' · ')
  const hint = offline ? '내 서버에 연결되지 않습니다'
    : paused ? `멈춤 · ${when} · 누르면 새로`
      : stale ? `일부는 이전 내용 · ${when}`
        : ' '
  const next = !brief.events.off && brief.events.value ? pickEvent(brief.events.value, now) : undefined
  const layout = next && sceneOf(brief, next, hint.trim() || status, offline || !!stale, now)
  const phone: Summary = { asOf: when, weather, next: next && { big: bigText(next, now), when: whenText(next, now), title: next.title }, news: headline(brief.news) }
  return { phone, layout, status: oneLine(status), body: lines.map(oneLine).join('\n') || "'다음 일정' 앱에 캘린더를 연결하면\n일정이 나옵니다", labels: rows.map(([label]) => label), focus: rows.length ? 0 : undefined, hint: oneLine(hint) || ' ', hintBright: offline || stale }
}
