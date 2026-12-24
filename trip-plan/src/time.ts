// 한국어로 적은 시각을 읽는다. 값은 그날 0시부터의 분이다. 밤 1시처럼 다음 날로 넘어가면 1440보다 크다.
const PART = '오전|오후|새벽|아침|점심|낮|저녁|밤|am|pm'
const ONE = `(?:(${PART})\\s*)?(\\d{1,2})(?::([0-5]\\d)(?!\\d)|\\s*시(?!간)(?:\\s*([0-5]?\\d)\\s*분|\\s*(반))?)(?:\\s*(am|pm)(?![a-z]))?`
const SPAN = `${ONE}(?:\\s*(?:~|->?|→|부터|에서)\\s*${ONE}(?:\\s*까지)?)?`
const SPAN_RE = new RegExp(SPAN, 'i')
const LEADING = new RegExp(`^(?:약\\s*)?${SPAN}`, 'i')

const EVENING = /^[\s\-:|]*(?:저녁|석식|야식|야경|야시장)/
const H24 = /(?:^|[^\d:])(?:1[3-9]|2[0-3]):[0-5]\d(?!\d)/
/** 13:00 이후를 24시간제로 적은 글인지. 그러면 6:30도 오전이다 */
export const uses24h = (text: string) => H24.test(text)

/** minutes 적힌 그대로의 값, sure 오전인지 오후인지 분명한지, either 끝나는 시각일 때 오전과 오후 모두 될 수 있는지 */
type Clock = { minutes: number; sure: boolean; either: boolean }
/** guessed: 오전인지 오후인지 적혀 있지 않아 짐작함 */
export type Span = { start: number; end: number | null; guessed: boolean }

function clock(part: string | undefined, hour: string, colon: string | undefined, spoken: string | undefined, half: string | undefined, h24: boolean): Clock | null {
  const h = Number(hour)
  const m = half ? 30 : Number(colon ?? spoken ?? 0)
  if (h > 24 || (h === 24 && m)) return null
  const known = (minutes: number): Clock => ({ minutes, sure: true, either: false })
  const p = part?.toLowerCase()
  // 오후 15시처럼 겹쳐 적은 것은 숫자를 믿는다.
  if (h > 12) return known(h * 60 + m)
  if (p === '오전' || p === 'am' || p === '새벽' || p === '아침') return known((h % 12) * 60 + m)
  if (p === '밤') return known((h === 12 ? 24 : h < 6 ? h + 24 : h + 12) * 60 + m)
  if ((p === '낮' || p === '점심') && h >= 9) return known(h * 60 + m)
  if (p) return known((h === 12 ? 12 : h + 12) * 60 + m)
  if (h === 0 || hour.startsWith('0') || (h24 && colon !== undefined)) return known(h * 60 + m)
  return { minutes: h * 60 + m, sure: false, either: true }
}

/** after보다 앞서지 않는 쪽을 고른다. 하루의 첫 일정이면 5시부터를 오전으로 본다 */
function settle(c: Clock, after: number | null): { minutes: number; guessed: boolean } {
  // 밤 일정 뒤의 1시는 다음 날 새벽이다.
  if (after !== null && after >= 20 * 60 && c.minutes < 5 * 60) return { minutes: c.minutes + 1440, guessed: !c.sure }
  if (c.sure) return { minutes: c.minutes, guessed: false }
  const late = after === null ? c.minutes < 5 * 60 : c.minutes < after
  return { minutes: c.minutes + (late ? 720 : 0), guessed: late }
}

function spanOf(m: RegExpMatchArray, after: number | null, h24: boolean, title: string): Span | null {
  const first = clock(m[1] ?? m[6], m[2], m[3], m[4], m[5], h24)
  if (!first) return null
  // '7시 저녁 식사'는 하루의 첫 일정이어도 오후다.
  const evening = !first.sure && first.minutes >= 5 * 60 && first.minutes < 720 && EVENING.test(title)
  const start = evening ? { minutes: first.minutes + 720, guessed: true } : settle(first, after)
  if (!m[8]) return { start: start.minutes, end: null, guessed: start.guessed }
  const last = clock(m[7] ?? m[12], m[8], m[9], m[10], m[11], h24)
  if (!last) return null
  // 시작 다음에 오는 가장 가까운 시각. 22:00~7:00처럼 자정을 넘길 수 있다.
  const end = (last.either ? [0, 720, 1440, 2160] : [0, 1440]).map((n) => last.minutes + n).find((n) => n > start.minutes)
  return end === undefined ? null : { start: start.minutes, end, guessed: start.guessed }
}

/** 줄에서 일정 시각을 찾아 나머지 글과 함께 돌려준다. 맨 앞이나 맨 뒤에 적은 시각만 일정으로 본다. leadOnly면 맨 앞만 본다 */
export function takeTime(raw: string, after: number | null, leadOnly = false, h24 = uses24h(raw)): { span: Span; rest: string; meal: string } | null {
  // 2~4시 → 2시~4시
  const line = raw.replace(/(?<![\d:./])(\d{1,2})\s*([~-])\s*(\d{1,2}\s*시(?!간))/, '$1시$2$3')
  const lead = line.match(LEADING)
  if (lead) {
    const tail = line.slice(lead[0].length)
    // '3시까지 가능', '10시 이전'처럼 다른 말에 붙은 것은 일정이 아니다.
    if (!/^\s*(?:까지|이전|이후|전까지|마감)/.test(tail)) {
      const span = spanOf(lead, after, h24, tail)
      const rest = tail.replace(/^\s*(?:쯤|경|에|부터)?(?=\s|[-:~–|,.)\]→>]|$)\s*[-:~–|,.)\]→>]*\s*/, '').trim()
      if (span) return { span, rest, meal: /아침|점심|저녁/.exec(lead[1] ?? '')?.[0] ?? '' }
    }
  }
  const m = line.match(new RegExp(`^(.+?)[\\s(\\[]+${SPAN}\\s*[)\\]]?$`, 'i'))
  // '조식은 7시'는 일정이 아니라 설명이다.
  if (leadOnly || !m || /[가-힣](?:은|는)$/.test(m[1].trim())) return null
  const time = line.slice(m[1].length).match(SPAN_RE)
  const span = time && spanOf(time, after, h24, m[1])
  return span ? { span, rest: m[1].replace(/[\s\-:|,]+$/, '').trim(), meal: '' } : null
}

const two = (n: number) => String(n).padStart(2, '0')
export const clockText = (minutes: number) => `${two(Math.floor(minutes / 60) % 24)}:${two(minutes % 60)}`
export const spanText = (s: { start: number; end: number | null }) => clockText(s.start) + (s.end === null ? '' : `~${clockText(s.end)}`)
