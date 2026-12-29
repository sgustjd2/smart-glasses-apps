// 안경에 띄울 글과, 조작에 따른 화면 상태를 만든다.
import { getTextWidth } from '@evenrealities/pretext'
import type { Layout, Pic } from './scene.ts'
import { BODY_LINES, IDLE_MS } from './device.ts'
import { type Agenda, type CalendarEvent, nextOf, upcoming } from './events.ts'
import type { Action } from './input.ts'
import { oneLine, wrap } from './text.ts'

/** hint가 있으면 제목 대신 띄운다. focus는 밝게 보일 줄(없으면 모두), paragraph는 여러 줄로 넘기는 글 */
export type GlassesView = { status: string; body: string; hint: string; hintBright: boolean; focus?: number; paragraph?: boolean; layout?: Layout }
/** shown 직접 넘겨 고른 일정. null이면 다음 일정을 따라간다. page 메모의 쪽. null이면 일정 화면 */
export type State = { shown: string | null; page: number | null; touched: number }

const MIN = 60_000
const DAY = 24 * 60 * MIN
const WEEK = '일월화수목금토'
const two = (n: number) => String(n).padStart(2, '0')
export const clock = (ms: number) => { const d = new Date(ms); return `${two(d.getHours())}:${two(d.getMinutes())}` }
const midnight = (ms: number) => new Date(ms).setHours(0, 0, 0, 0)
const daysFrom = (now: number, ms: number) => Math.round((midnight(ms) - midnight(now)) / DAY)

export function dayName(ms: number, now: number): string {
  const days = daysFrom(now, ms)
  const d = new Date(ms)
  return days === 0 ? '오늘' : days === 1 ? '내일' : `${d.getMonth() + 1}/${d.getDate()} (${WEEK[d.getDay()]})`
}

export function timeText(e: CalendarEvent, now: number): string {
  const day = dayName(Math.max(e.start, now), now)
  if (e.allDay) return `${day} 종일`
  const end = midnight(e.end) === midnight(e.start) ? clock(e.end) : `${dayName(e.end, now)} ${clock(e.end)}`
  return `${daysFrom(now, e.start) ? `${dayName(e.start, now)} ` : ''}${clock(e.start)}–${end}`
}

export function leftText(e: CalendarEvent, now: number): string {
  if (e.allDay) return e.start <= now ? '오늘 종일' : `${dayName(e.start, now)} 종일`
  if (e.start <= now) {
    const rest = Math.ceil((e.end - now) / MIN)
    return rest <= 0 ? '방금 시작' : rest < 60 ? `진행 중 · ${rest}분 남음` : '진행 중'
  }
  const minutes = Math.ceil((e.start - now) / MIN)
  if (minutes < 60) return `${minutes}분 뒤`
  const days = daysFrom(now, e.start)
  if (days === 0) return `${Math.floor(minutes / 60)}시간${minutes % 60 ? ` ${minutes % 60}분` : ''} 뒤`
  return days === 1 ? '내일' : `${days}일 뒤`
}

function pick(events: CalendarEvent[], shown: string | null, now: number) {
  const list = upcoming(events, now)
  const chosen = list.find((e) => e.id === shown)
  return { list, chosen, event: chosen ?? nextOf(list, now) }
}

/** 메모는 긴 글이라 한 상자에서 넘긴다 */
const MEMO_LINES = BODY_LINES + 1

function memoPages(e: CalendarEvent): string[] {
  const lines = wrap(e.memo)
  if (!lines.length) return ['메모가 없습니다']
  return Array.from({ length: Math.ceil(lines.length / MEMO_LINES) }, (_, i) => lines.slice(i * MEMO_LINES, (i + 1) * MEMO_LINES).join('\n'))
}

export const isBlank = (state: State, now: number) => now - state.touched >= IDLE_MS

/** 조작 하나를 반영한 새 상태. 종료와 다시 돌아옴은 여기서 다루지 않는다 */
export function press(state: State, action: Action, events: CalendarEvent[], now: number): State {
  // 비운 화면에서의 첫 조작은 화면만 다시 켠다.
  if (isBlank(state, now)) return { shown: null, page: null, touched: now }
  const { list, chosen, event } = pick(events, state.shown, now)
  // 보던 일정이 끝났으면 메모를 닫는다.
  const next = { shown: chosen ? state.shown : null, page: chosen ? state.page : null, touched: now }
  if (!event) return next
  if (action === 'tap') return { ...next, shown: event.id, page: next.page === null ? 0 : null }
  if (action !== 'next' && action !== 'prev') return next
  const step = action === 'next' ? 1 : -1
  if (next.page !== null) {
    const count = memoPages(event).length
    return { ...next, page: (next.page + step + count) % count }
  }
  return { ...next, shown: list[(list.indexOf(event) + step + list.length) % list.length].id }
}

/** 상자 폭에 맞게 자른다 */
const fitIn = (text: string, width: number) => {
  const line = oneLine(text)
  if (getTextWidth(line) <= width) return line
  const chars = [...line.replace(/…$/, '')]
  while (chars.length && getTextWidth(`${chars.join('')}…`) > width) chars.pop()
  return `${chars.join('')}…`
}

/** 시작까지 남은 시간을 크게. '진행 중 · 30분 남음'의 앞부분은 작은 이름표로 올린다 */
function leftPic(e: CalendarEvent, now: number): Pic {
  const parts = leftText(e, now).split(' · ')
  const value = e.allDay ? '종일' : parts[parts.length - 1]
  const label = e.allDay ? dayName(Math.max(e.start, now), now) : parts.length > 1 ? parts[0] : e.start > now ? '시작까지' : '지금'
  const run: [string, number][] = (value.match(/\d+|\D+/g) ?? []).map((part) => [part, /\d/.test(part) ? 92 : /\d/.test(value) ? 32 : 72])
  return { x: 8, y: 42, w: 288, h: 122, ops: [['text', label, 6, 28, 24, '#999'], ['run', 6, 108, run, 280]] }
}

/** 위에 큰 남은 시간, 아래 테두리 카드에 제목과 시각·장소, 맨 아래에 그다음 일정 */
function sceneOf(list: CalendarEvent[], e: CalendarEvent, title: string, bright: boolean, now: number): Layout {
  const after = list[list.indexOf(e) + 1]
  const when = after && (after.allDay ? timeText(after, now) : `${daysFrom(now, after.start) > 0 ? `${dayName(after.start, now)} ` : ''}${clock(after.start)}`)
  return {
    key: `event|${e.id}`,
    boxes: [
      { x: 8, y: 4, w: 560, h: 35, text: fitIn(title, 548), color: bright ? 4 : 2 },
      { x: 8, y: 170, w: 560, h: 72, text: `${fitIn(e.title, 540)}\n${fitIn([timeText(e, now), e.place].filter(Boolean).join(' · '), 540)}`, border: 1 },
      { x: 8, y: 248, w: 560, h: 35, text: after ? fitIn(`그다음 ${when} ${after.title}`, 548) : ' ', color: 2 },
    ],
    pics: [leftPic(e, now)],
  }
}

/** error 서버에서 받지 못한 까닭. agenda.error는 서버가 캘린더를 읽지 못한 까닭 */
export function glassesView(agenda: Agenda | null, state: State, error: string, now: number): GlassesView {
  if (isBlank(state, now)) return { status: ' ', body: ' ', hint: ' ', hintBright: false }
  const trouble = error || agenda?.error || ''
  const at = agenda?.at ? `${clock(agenda.at)} 정보` : ''
  const problem = [trouble, trouble && at].filter(Boolean).join(' · ')
  const plain = (body: string, hint = ' ', bright = false): GlassesView => ({ status: '다음 일정', body, hint, hintBright: bright, focus: 0 })
  if (!agenda) return plain(error || '받는 중입니다')
  if (!agenda.connected) return plain('연결한 캘린더가 없습니다\n폰 화면에서 연결해 주세요', error || ' ', !!error)

  const { list, chosen, event } = pick(agenda.events, state.shown, now)
  if (!event) return plain(agenda.at ? '일주일 안에 일정이 없습니다' : problem || '받는 중입니다', problem && agenda.at ? oneLine(problem) : ' ', !!problem)
  if (state.page !== null && chosen) {
    const pages = memoPages(event)
    const page = Math.min(state.page, pages.length - 1)
    const position = pages.length > 1 ? `${page + 1}/${pages.length} · ` : ''
    return { status: oneLine(`${position}${event.title}`), body: pages[page], hint: ' ', hintBright: false, paragraph: true }
  }
  const position = `${list.indexOf(event) + 1}/${list.length}`
  const hint = trouble ? oneLine([position, at, trouble].filter(Boolean).join(' · ')) : ' '
  return {
    layout: sceneOf(list, event, trouble ? hint : `일정 ${position}`, !!trouble, now),
    status: oneLine(`${position} · ${leftText(event, now)}`),
    body: [event.title, timeText(event, now), event.place].filter(Boolean).map(oneLine).join('\n'),
    // 안내가 제목을 대신하므로 몇 번째인지와 받은 시각을 앞에 둔다. 뒤는 잘릴 수 있다.
    hint,
    hintBright: !!trouble,
    focus: 0,
  }
}
