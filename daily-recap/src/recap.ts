// 오늘 모은 것을 안경과 폰에 띄울 글로 만든다.
import { getTextWidth } from '@evenrealities/pretext'
import { BODY_LINES, LINE_WIDTH } from './device.ts'
import { oneLine } from './text.ts'

/** off 쓰지 않는 것이라 줄을 뺀다. error 확인하지 못한 까닭 */
export type Part<T> = { value?: T; off?: boolean; error?: string }
export type Meet = { title: string; at: number; summary: string; busy: boolean }
export type Recap = {
  at: number
  events: Part<{ title: string; start: number; allDay: boolean }[]>
  done: Part<string[]>
  left: Part<string[]>
  meetings: Part<Meet[]>
  spent: Part<{ shop: string; total: number; at: number }[]>
  /** 내 컴퓨터의 AI가 쓴 한두 줄. 없으면 뺀다 */
  line?: string
}
/** head와 sub는 안경 카드의 두 줄, line은 폰의 한 줄 */
export type Section = { key: string; label: string; head: string; sub: string; line: string; detail: string[] }

const clock = (t: number) => { const d = new Date(t); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }
const won = (n: number) => `${n.toLocaleString('ko-KR')}원`

/** 회의 요약의 '[정한 것]\n- 내용'을 '정한 것 · 내용' 한 줄씩으로 바꾼다. '없음'은 뺀다 */
function summaryLines(summary: string): string[] {
  let block = ''
  return summary.split('\n').flatMap((raw) => {
    const line = raw.trim()
    const head = line.match(/^\[(.+)\]$/)
    if (head) { block = head[1]; return [] }
    const text = line.replace(/^- /, '')
    return !text || text === '없음' ? [] : [block ? `${block} · ${text}` : text]
  })
}

export function sectionsOf(r: Recap): Section[] {
  const out: Section[] = []
  const add = (key: string, label: string, head: string, sub: string, detail: string[]) => out.push({ key, label, head, sub, line: sub ? `${head} · ${sub}` : head, detail })
  const failed = (key: string, label: string, why = '확인 못 함') => add(key, label, label, why, [])
  if (r.line) add('line', '요약', r.line, '', [r.line])

  const { value: events } = r.events
  if (events) {
    const timed = events.filter((e) => !e.allDay).at(-1)
    const last = timed ? `마지막 ${clock(timed.start)} ${timed.title}` : events[0]?.title
    add('events', '일정', events.length ? `일정 ${events.length}` : '일정', events.length ? last! : '지나간 것 없음', events.map((e) => `${e.allDay ? '종일' : clock(e.start)} ${e.title}`))
  } else if (!r.events.off) failed('events', '일정')

  const { value: done } = r.done
  const { value: left } = r.left
  if (done && left) add('tasks', '할 일', `끝낸 일 ${done.length}`, `남은 일 ${left.length}`, [...done.map((t) => `끝냄 · ${t}`), ...left.map((t) => `남음 · ${t}`)])
  else if (!r.done.off) failed('tasks', '할 일', r.done.error === 'permission' ? '맥에서 접근 허용 필요' : undefined)

  const meets = r.meetings.value
  if (meets?.length) {
    const name = (m: Meet) => m.title || (m.busy ? '정리 중' : '제목 없음')
    add('meetings', '회의', `회의 ${meets.length}`, name(meets[0]), meets.flatMap((m) => [`${clock(m.at)} ${name(m)}`, ...summaryLines(m.summary)]))
  } else if (r.meetings.error) failed('meetings', '회의')

  const paid = r.spent.value
  if (paid?.length) {
    add('spent', '쓴 돈', `쓴 돈 ${paid.length}건`, won(paid.reduce((sum, p) => sum + p.total, 0)), paid.map((p) => `${clock(p.at)} ${p.shop || '가게 모름'} ${won(p.total)}`))
  } else if (r.spent.error) failed('spent', '쓴 돈')
  return out
}

/** 안경 폭에 맞춰 줄을 나눈다 */
export function wrap(text: string): string[] {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word
    if (getTextWidth(next) <= LINE_WIDTH) { line = next; continue }
    if (line) lines.push(line)
    line = ''
    for (const c of word) {
      if (getTextWidth(line + c) > LINE_WIDTH) { lines.push(line); line = '' }
      line += c
    }
  }
  return line ? [...lines, line] : lines
}

export function pagesOf(section: Section): string[] {
  const lines = section.detail.flatMap((d) => wrap(oneLineKeep(d)))
  const pages: string[] = []
  for (let i = 0; i < lines.length; i += BODY_LINES) pages.push(lines.slice(i, i + BODY_LINES).join('\n'))
  return pages.length ? pages : [section.line]
}

/** 안경 글꼴에 없는 글자는 빼되 길이는 자르지 않는다 */
const oneLineKeep = (text: string) => text.split(' ').map((w) => oneLine(w)).filter(Boolean).join(' ')

/** 지금 보는 곳. open이 없으면 전체 화면. 요약이 늦게 끼어들어도 고른 것이 그대로이게 이름으로 기억한다 */
export type State = { open: string | null; focus: string | null; page: number }
export const START: State = { open: null, focus: null, page: 0 }

const focusOf = (state: State, sections: Section[]) => Math.max(0, sections.findIndex((s) => s.key === state.focus))

export function act(state: State, action: 'tap' | 'next' | 'prev', sections: Section[]): State {
  const step = action === 'next' ? 1 : -1
  const open = sections.find((s) => s.key === state.open)
  if (open) {
    if (action === 'tap') return { ...state, open: null, page: 0 }
    const last = pagesOf(open).length - 1
    return { ...state, page: Math.min(last, Math.max(0, state.page + step)) }
  }
  if (!sections.length) return START
  const focus = focusOf(state, sections)
  if (action === 'tap') return { open: sections[focus].key, focus: sections[focus].key, page: 0 }
  return { open: null, focus: sections[Math.min(sections.length - 1, Math.max(0, focus + step))].key, page: 0 }
}

export type Card = { head: string; sub: string; on: boolean }
export type GlassesView = { status: string; hint: string; hintBright: boolean; body: string; summary?: { text: string; on: boolean }; cards?: Card[] }

/** 요약 상자는 세 줄이다 */
export const summaryText = (text: string) => {
  const lines = wrap(oneLineKeep(text))
  return lines.length <= 3 ? lines.join('\n') : [...lines.slice(0, 2), oneLine(lines.slice(2).join(' '))].join('\n')
}

export function glassesView(recap: Recap | undefined, state: State, now: number, problem: '' | 'offline' | 'paused'): GlassesView {
  const day = new Date(recap?.at ?? now)
  const title = `${day.getMonth() + 1}월 ${day.getDate()}일 정리`
  const status = recap ? `${title} · ${clock(recap.at)} 기준` : title
  const hint = problem === 'offline' ? '내 서버에 연결되지 않습니다' : problem === 'paused' ? `멈춤 · ${status} · 누르면 새로` : ' '
  const base = { status, hint, hintBright: problem === 'offline' }
  if (!recap) return { ...base, body: problem === 'offline' ? '서버를 켰는지 확인해 주세요' : '모으는 중' }
  const sections = sectionsOf(recap)
  if (!sections.length) return { ...base, body: '아직 모을 것이 없습니다\n캘린더, 미리 알림, 회의 정리를 쓰면\n여기에 나옵니다' }
  const open = sections.find((s) => s.key === state.open)
  if (open) {
    const pages = pagesOf(open)
    const page = Math.min(state.page, pages.length - 1)
    return { ...base, status: `${open.label}${pages.length > 1 ? ` ${page + 1}/${pages.length}` : ''} · 누르면 처음`, body: pages[page] }
  }
  const focused = sections[focusOf(state, sections)].key
  const summary = sections.find((s) => s.key === 'line')
  return {
    ...base, body: '',
    summary: summary && { text: `${focused === 'line' ? '> ' : ''}${summary.head}`, on: focused === 'line' },
    cards: sections.filter((s) => s !== summary).map((s) => ({ head: s.head, sub: s.sub, on: s.key === focused })),
  }
}
