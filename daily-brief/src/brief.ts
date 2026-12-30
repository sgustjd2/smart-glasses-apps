// 다섯 곳에서 받은 것을 안경에 띄울 글로 만든다.
import { getTextWidth } from '@evenrealities/pretext'
import type { Box, Layout, Pic } from './scene.ts'
import { type CalendarEvent, nextOf, upcoming } from '../../next-event/src/events.ts'
import { advice, needsMask, worstOf } from '../../rain-alert/src/air.ts'
import { wrap, type Headline } from '../../news-headlines/src/news.ts'
import type { Job } from '../../ai-board/src/jobs.ts'
import type { Forecast } from '../../rain-alert/src/forecast.ts'
import { OLD_MS, summary } from '../../rain-alert/src/view.ts'
import type { Task } from '../../reminders/src/tasks.ts'
import { oneLine } from './text.ts'

/** off 쓰지 않는 것이라 줄을 뺀다. error 확인하지 못한 까닭이고, value가 있으면 이전 값이다 */
export type Part<T> = { value?: T; at?: number; off?: boolean; error?: string }
export type Brief = { weather: Part<Forecast>; events: Part<CalendarEvent[]>; tasks: Part<Task[]>; jobs: Part<Job[]>; news: Part<Headline[]> }
export type GlassesView = { status: string; body: string; hint: string; hintBright: boolean; focus?: number; paragraph?: boolean; labels?: string[]; layout?: Layout; phone?: Summary; battery?: number }
/** 폰 화면이 안경과 같은 내용을 나눠 그릴 때 쓰는 값 */
export type Summary = { asOf: string; next?: { big: string; when: string; title: string; note?: string }; rows: [string, string][] }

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

/** 지난 것, 오늘 것, 기한 없는 것. 말로 적은 것은 기한이 없다 */
export const todayTasks = ({ value }: Part<Task[]>, now: number): Task[] => (value ?? []).filter((t) => t.due === null || t.due < startOfDay(now) + 86_400_000)

export function taskLine({ value, off, error }: Part<Task[]>, now: number): string {
  if (off) return ''
  if (!value) return error === 'permission' ? '맥에서 미리 알림 접근을 허용해 주세요' : error ? '할 일 확인 못 함' : '할 일 확인 중'
  const today = todayTasks({ value }, now)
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

/** 이 안에 시작하는 일정이 있으면 나가기 전 화면 */
const SOON_MS = 60 * 60_000

type Moment = { mode: 'during' | 'before'; event: CalendarEvent; next?: CalendarEvent } | { mode: 'normal' }
/** 일정 시각만 보고 고른다. 종일 일정은 상황을 바꾸지 않는다 */
export function momentOf({ value, off }: Part<CalendarEvent[]>, now: number): Moment {
  const timed = off ? [] : (value ?? []).filter((e) => !e.allDay).sort((a, b) => a.start - b.start)
  const later = timed.filter((e) => e.start > now)
  const current = timed.filter((e) => e.start <= now && e.end > now).sort((a, b) => a.end - b.end)[0]
  if (current) return { mode: 'during', event: current, next: later.find((e) => dayOf(e.start, now) === '') }
  return later[0] && later[0].start - now <= SOON_MS ? { mode: 'before', event: later[0] } : { mode: 'normal' }
}

const span = (ms: number) => until(ms).replace(/ 뒤$/, '')

/** 일정 중과 일정 전: 남은 시간을 크게, 아래에 제목과 상자 하나 */
function countScene(key: string, title: string, big: string, label: string, name: string, card: string, bright: boolean): Layout {
  return {
    key,
    boxes: [
      { x: 8, y: 4, w: 560, h: 35, text: fitIn(title, 548), color: bright ? 4 : 2 },
      { x: 304, y: 84, w: 268, h: 35, text: fitIn(label, 256) },
      { x: 8, y: 164, w: 560, h: 35, text: fitIn(name, 548) },
      ...(card ? [{ x: 8, y: 208, w: 560, h: 72, text: card, border: 1 }] : []),
    ],
    pics: [{ x: 8, y: 48, w: 288, h: 112, ops: [['text', big, 4, 84, big.includes('시간') ? 52 : 88, '#fff', 'left', 280]] }],
  }
}

/** 밀어서 넘기는 할 일 한 건 */
function taskScene(tasks: Task[], page: number, title: string, bright: boolean, now: number): Layout {
  const t = tasks[page - 1]
  const late = t.due !== null && t.due < startOfDay(now) ? '기한 지남' : ''
  return {
    key: 'task',
    boxes: [
      { x: 8, y: 4, w: 560, h: 35, text: fitIn(`할 일 ${page}/${tasks.length} · ${title}`, 548), color: bright ? 4 : 2 },
      { x: 8, y: 56, w: 560, h: 95, text: wrap(t.title, 3).join('\n'), border: 1 },
      { x: 8, y: 178, w: 560, h: 35, text: oneLine([t.list, late].filter(Boolean).join(' · ')) || ' ', color: 2 },
    ],
  }
}

/** 상황이 바뀌었는지 볼 때 쓰는 값 */
export const momentKey = (events: Part<CalendarEvent[]>, now: number) => {
  const m = momentOf(events, now)
  return m.mode === 'normal' ? m.mode : `${m.mode}|${m.event.id}|${m.event.start}`
}

/** 안경 배터리를 아는 때에만 붙인다. 폰에는 받은 시각 옆에 적는다 */
export function withBattery(v: GlassesView, battery: number | undefined): GlassesView {
  if (battery === undefined) return v
  return { ...v, battery, phone: v.phone && { ...v.phone, asOf: `${v.phone.asOf} · 안경 ${battery}%` } }
}

/** 오른쪽 위에 배터리 자리를 둔다. 겹치는 윗줄은 좁혀서 다시 자른다 */
export function batteryCorner(layout: Layout, battery: number | undefined): Layout {
  if (battery === undefined) return layout
  const left = 440
  const boxes = layout.boxes.map((b) => (b.y < 39 && b.x + b.w > left - 8 ? { ...b, w: left - 8 - b.x, text: fitIn(b.text, left - 20 - b.x) || ' ' } : b))
  return { ...layout, boxes: [...boxes, { x: left, y: 4, w: 136, h: 35, text: `배터리 ${battery}%`, color: 2 }] }
}

/** page 0은 상황에 맞는 화면, 1부터는 할 일 한 건씩 */
export function glassesView(brief: Brief, now: number, paused: boolean, page = 0): GlassesView {
  const date = new Date(now)
  const moment = momentOf(brief.events, now)
  const locals = [brief.events, brief.tasks, brief.jobs]
  const stale = locals.some((p) => p.error && p.value)
  const offline = locals.every((p) => p.error === 'offline')
  const at = Math.min(...locals.flatMap((p) => (p.value && p.at ? [p.at] : [])))
  // 화면이 멈추면 스스로 알릴 수 없어, 받은 시각을 늘 제목에 둔다. 아직 받은 것이 없으면 날짜를 둔다.
  const when = Number.isFinite(at) ? `${clock(at)} 기준` : `${date.getMonth() + 1}/${date.getDate()} (${WEEKDAY[date.getDay()]})`
  const weather = weatherText(brief.weather, now)
  // 일정 중에는 그 일정에 집중하게 날씨와 뉴스를 숨긴다.
  const during = moment.mode === 'during'
  const status = [when, during ? '' : weather].filter(Boolean).join(' · ')
  const hint = offline ? '내 서버에 연결되지 않습니다'
    // 일정 중과 일정 전에는 남은 시간이 계속 줄어, 멈췄다고 하지 않고 일정을 받은 때만 알린다.
    : paused ? (moment.mode === 'normal' ? `멈춤 · ${when} · 누르면 새로` : `일정 ${when}`)
      : stale ? `일부는 이전 내용 · ${when}`
        : ' '
  const title = hint.trim() || status
  const bright = offline || !!stale

  const tasks = taskLine(brief.tasks, now)
  const jobs = jobLine(brief.jobs)
  const news = during ? '' : headline(brief.news)
  const shown = (label: string, line: string): [string, string] => [label, line.replace(/^할 일 (\d+)(?= ·|$)/, '$1건').replace(/^(할 일|AI) /, '')]
  const rows = [...(tasks ? [shown('할 일', tasks)] : []), ...(jobs ? [shown('AI', jobs)] : []), ...(during || !weather ? [] : [shown('날씨', weather)]), ...(news ? [['뉴스', news] as [string, string]] : [])]

  let layout: Layout | undefined
  let next: Summary['next']
  let body: [string, string][]
  if (moment.mode !== 'normal') {
    const e = moment.event
    const big = span((during ? e.end : e.start) - now)
    const label = during ? `남음 · ~${clock(e.end)}` : `뒤 시작 · ${clock(e.start)}`
    const then = during ? moment.next : undefined
    const forecast = brief.weather.value
    // 나갈 때 챙길 것. 챙길 것이 없으면 날씨를 둔다.
    const take = during || !forecast ? '' : advice(summary(forecast, now).umbrella, forecast.air) || weather
    const card = during ? (then ? [`다음 · ${clock(then.start)}`, then.title] : ['다음 일정 없음']) : [e.place, take].filter(Boolean)
    layout = countScene(`${moment.mode}|${e.id}|${e.start}`, title, big, label, e.title, card.map((line) => fitIn(line, 544)).join('\n'), bright)
    next = { big, when: label, title: e.title, note: card.join(' · ') }
    body = [['일정', e.title], ['일정', `${big} ${label}`], ...card.map((line): [string, string] => ['일정', line])]
  } else {
    const event = !brief.events.off && brief.events.value ? pickEvent(brief.events.value, now) : undefined
    if (event) {
      layout = sceneOf(brief, event, title, bright, now)
      next = { big: bigText(event, now), when: whenText(event, now), title: event.title }
    }
    body = [['일정', eventLine(brief.events, now)], ['할 일', tasks], ['AI', jobs], ['뉴스', newsLine(brief.news)]]
    body = body.filter(([, line]) => line)
  }
  // 캘린더가 없으면 상황 화면이 나오지 않는 까닭을 알린다.
  const connect: [string, string][] = brief.events.off ? [['일정', "'다음 일정' 앱에 캘린더를 연결하면 일정 중·일정 전 화면이 나옵니다"]] : []
  const phone: Summary = { asOf: when, next, rows: [...connect, ...(next || !body.some(([label]) => label === '일정') ? [] : [shown('일정', eventLine(brief.events, now))]), ...rows] }

  const list = todayTasks(brief.tasks, now)
  if (page > 0 && page <= list.length) layout = taskScene(list, page, hint.trim() || when, bright, now)

  return { phone, layout, status: oneLine(status), body: body.map(([, line]) => oneLine(line)).join('\n') || "'다음 일정' 앱에 캘린더를 연결하면\n일정이 나옵니다", labels: body.map(([label]) => label), focus: body.length ? 0 : undefined, hint: oneLine(hint) || ' ', hintBright: offline || stale }
}
