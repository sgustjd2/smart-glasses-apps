// 붙여넣은 여행 일정을 날짜와 일정으로 나눈다.
import { circledNumber, plain } from './text.ts'
import { type Span, takeTime, uses24h } from './time.ts'

/** 월, 일은 1부터. 시간대와 상관없는 달력 날짜 */
export type Day = { y: number; m: number; d: number }
/** 차례. date가 null이면 출발일을 알아야 한다 */
export type PlanDay = { number: number; date: Day | null; label: string }
export type Item = { day: number; span: Span | null; title: string; details: string[] }
export type Plan = { title: string; days: PlanDay[]; items: Item[]; skipped: string[]; needsStart: boolean }

const URL_RE = /(?:https?:\/\/|www\.)\S+/gi
const DAY_RE = /^(?:제?\s*(\d{1,2})\s*일\s*(?:차|째)|day\s*[.#-]?\s*(\d{1,2})(?!\d))\s*/i
const WEEK = '(?:\\s*[(\\[]?\\s*[월화수목금토일](?:요일)?\\s*[)\\]]|\\s*[월화수목금토일]요일|\\s+[월화수목금토일](?=\\s|$))?'
const DATE_RE = new RegExp(`^(?:(20\\d\\d)\\s*[.\\-/년]\\s*(\\d{1,2})\\s*[.\\-/월]\\s*(\\d{1,2})|(\\d{1,2})\\s*[./월]\\s*(\\d{1,2}))(?![\\d:])\\s*일?\\.?${WEEK}(?=$|[\\s,:~\\-)\\]])`)

const utc = (d: Day) => Date.UTC(d.y, d.m - 1, d.d)
export function addDays(d: Day, n: number): Day {
  const t = new Date(utc(d) + n * 86_400_000)
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() }
}
export const sameDay = (a: Day, b: Day) => utc(a) === utc(b)
export const isDay = (d: Day) => { const t = addDays(d, 0); return t.m === d.m && t.d === d.d }
export const dayText = (d: Day) => `${d.m}/${d.d}(${'일월화수목금토'[new Date(utc(d)).getUTCDay()]})`

/** 연도가 없으면 오늘과 가까운 해로 본다. 지난 두 달까지는 다녀온 여행으로 친다 */
function withYear(y: string | undefined, m: number, d: number, today: Day): Day | null {
  const day = { y: y ? Number(y) : today.y, m, d }
  if (!y) {
    const gap = (utc(day) - utc(today)) / 86_400_000
    if (gap < -60) day.y++
    else if (gap > 305) day.y--
  }
  return isDay(day) ? day : null
}

function takeDate(text: string, today: Day): { date: Day; rest: string } | null {
  const m = text.match(DATE_RE)
  if (!m) return null
  const date = withYear(m[1], Number(m[2] ?? m[4]), Number(m[3] ?? m[5]), today)
  return date && { date, rest: text.slice(m[0].length) }
}

/** '28일 (월)'처럼 달이 없으면 요일이 맞는 가장 가까운 날로 본다 */
function takeWeekday(text: string, today: Day): { date: Day; rest: string } | null {
  const m = text.match(/^(\d{1,2})\s*일\s*(?:[(\[]\s*([월화수목금토일])(?:요일)?\s*[)\]]|([월화수목금토일])요일)/)
  if (!m) return null
  const near = [...Array(120).keys()].flatMap((n) => (n && n <= 14 ? [n, -n] : [n]))
  for (const n of near) {
    const date = addDays(today, n)
    if (date.d === Number(m[1]) && dayText(date).endsWith(`(${m[2] ?? m[3]})`)) return { date, rest: text.slice(m[0].length) }
  }
  return null
}

const trimEdge = (s: string) => s.replace(/^[\s\-–:|,.)\]~>】]+/, '').replace(/[\s\-–:|,(\[]+$/, '')
const BULLET = /^\s*(?:[-*•·▪◦○●■□▶►→ㄴ└]|\d{1,2}[.)](?=\s))\s*/

/** indent 들여쓴 폭. ㄴ, →로 시작하면 윗줄에 딸린 것으로 본다 */
type Line = { text: string; indent: number; bullet: boolean }
function linesOf(raw: string): Line[] {
  const out: Line[] = []
  for (const source of raw.replace(/\r\n?/g, '\n').split('\n')) {
    const blank = source.match(/^\s*/)![0].replace(/\t/g, '    ').length
    let text = plain(source.replace(/(\d)\ufe0f?\u20e3/g, '$1. ').replace(/^\s*([①-⑳])\s*/, (_, c: string) => `${circledNumber(c)}. `)).trim()
    text = text.replace(/^(?:[\p{Extended_Pictographic}\p{Emoji_Modifier}\u200d\ufe0f]|\s)+/u, (s) => (/^\d/.test(s) ? s : ''))
    const heading = /^#{1,6}\s/.test(text)
    text = text.replace(/^#{1,6}\s+/, '').replace(/\*\*|__/g, '').replace(/^\[|\](?=\s*$)/g, '').trim()
    // 표의 한 줄
    if (/^\|.*\|$/.test(text)) text = text.slice(1, -1).replace(/\s*\|\s*/g, ' ').trim()
    const bullet = BULLET.test(text)
    text = text.replace(BULLET, '').replace(/^(?:\[[ x]\])\s*/i, '').trim()
    if (text && !/^[-=_*~─━\s:]+$/.test(text)) out.push({ text, indent: heading ? 0 : /^[ㄴ└→]/.test(source.trim()) ? 99 : blank, bullet })
  }
  return out
}

export function parsePlan(raw: string, today: Day, startDate: Day | null = null): Plan {
  const plan: Plan = { title: '', days: [], items: [], skipped: [], needsStart: false }
  let after: number | null = null
  let titleDate: Day | null = null
  let last: Item | null = null
  /** 시각이 적힌 일정 다음 줄은 그 일정의 세부 내용으로 본다. 시각이 없는 날은 줄마다 일정 하나다 */
  let lastTimed = false
  const h24 = uses24h(raw)
  const meals = new Map<Item, string>()
  let lastLine = { indent: 0, bullet: false }

  const openDay = (number: number, date: Day | null, label: string) => {
    plan.days.push({ number, date, label })
    after = null
    last = null
    lastTimed = false
  }
  const here = () => {
    if (!plan.days.length) openDay(1, titleDate, '')
    return plan.days.length - 1
  }

  for (const { text: source, indent, bullet } of linesOf(raw)) {
    /** 윗 일정에 딸린 줄 */
    const sub: boolean = last !== null && indent > lastLine.indent + 1
    const under: boolean = lastTimed && (sub || (bullet && !lastLine.bullet))
    let text = source.replace(URL_RE, ' ').replace(/\s+/g, ' ').trim()
    if (!text) { plan.skipped.push(source); continue }

    // 1일차 (12/27) 오사카 도착, 12/27 토요일, 12/27 15:00 체크인
    let number: number | null = null
    let date: Day | null = null
    let rest = text
    if (!sub) {
      // <1일차>, 【1일차】, (12/27)
      if (/^[<【(「]\s*(?:제?\s*\d|day)/i.test(rest)) rest = rest.slice(1).trim()
      const n = rest.match(DAY_RE)
      if (n) { number = Number(n[1] ?? n[2]); rest = rest.slice(n[0].length).replace(/^[\s\-–:|,.()\[\]>】」]+/, '') }
      const d = takeDate(rest, today) ?? takeWeekday(rest, today)
      if (d) { date = d.date; rest = d.rest }
      if (!n && d) {
        const m = rest.match(DAY_RE) ?? rest.match(/^\s*[(\[]?\s*(\d{1,2})\s*일\s*차\s*[)\]]?/)
        if (m) { number = Number(m[1] ?? m[2]); rest = rest.slice(m[0].length) }
      }
    }
    const first = !plan.days.length && !plan.items.length
    // 12/27~12/30 오사카 여행: 첫 줄의 기간은 제목이다.
    if (date && number === null && first && !plan.title && /^\s*[~-]\s*\d/.test(rest)) {
      titleDate = date
      plan.title = trimEdge(rest.replace(/^\s*[~-]\s*(?:\d{1,2}\s*[./월]\s*)?\d{1,2}\s*일?\.?(?:\s*\(?[월화수목금토일]\)?(?=\s|$))?/, '')) || text
      continue
    }
    if (number !== null || date) {
      rest = trimEdge(rest)
      const now = plan.days.at(-1)
      const again = now && (date ? now.date && sameDay(now.date, date) : now.number === number)
      if (!again) {
        const label = takeTime(rest, null) ? '' : rest
        const passed = now?.date && date ? Math.round((utc(date) - utc(now.date)) / 86_400_000) : 1
        openDay(number ?? (now ? now.number + Math.max(passed, 1) : 1), date, label)
        if (label || !rest) continue
      } else if (!rest) continue
      text = rest
    }

    const read = (parts: string[]): ReturnType<typeof takeTime>[] => {
      let from: number | null = after
      return parts.map((part) => { const t = takeTime(part, from, under, h24); from = t?.span.start ?? from; return t })
    }
    // '아사쿠사 10시, 점심 12시'는 나눈 조각마다 시각이 있을 때만 나눈다.
    const split: ReturnType<typeof takeTime>[] = read(text.split(/,\s+/))
    const timed: ReturnType<typeof takeTime>[] = sub && lastTimed ? [] : split.every(Boolean) ? split : read([text])
    if (timed[0]) {
      for (const t of timed) {
        last = { day: here(), span: t!.span, title: t!.rest, details: [] }
        after = t!.span.start
        meals.set(last, t!.meal)
        plan.items.push(last)
      }
      lastTimed = true
      lastLine = { indent, bullet }
      continue
    }
    if (first && !plan.title && !plan.days.length) {
      plan.title = text
      const d = text.match(/(?:^|[\s(])((?:20\d\d\s*[.\-/년]\s*)?\d{1,2}\s*[./월]\s*\d{1,2})/)
      titleDate = d ? takeDate(d[1], today)?.date ?? null : null
      continue
    }
    // 시각만 적고 다음 줄에 할 일을 적은 경우
    if (last && !last.title) { last.title = text; continue }
    if (last && (sub || lastTimed)) { last.details.push(text); continue }
    // 날짜가 나오기 전의 글은 일정이 아니다.
    if (!plan.days.length) { plan.skipped.push(text); continue }
    last = { day: here(), span: null, title: text, details: [] }
    lastLine = { indent, bullet }
    plan.items.push(last)
  }
  for (const item of plan.items) item.title ||= meals.get(item) || '일정'

  // 적힌 날짜 하나로 나머지 날짜를 채운다.
  const known = plan.days.find((d) => d.date)
  const base = known ? addDays(known.date!, 1 - known.number) : titleDate ?? startDate
  plan.needsStart = !known && !titleDate && plan.items.length > 0
  if (base) for (const d of plan.days) d.date ??= addDays(base, d.number - 1)
  return plan
}
