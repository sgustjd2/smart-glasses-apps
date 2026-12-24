// 챙길 것에 적은 가격을 읽는다. '원'이 붙은 것만 가격으로 본다. 500ml나 30구를 금액으로 더하지 않는다.
const REST = '(?:\\s*(?:\\d,\\d{3}|\\d{1,4})(?!\\s*[만천백\\d]))?'
const HUNDRED = '(?:\\s*\\d\\s*백)?'
const THOUSAND = `(?:\\s*\\d\\s*천)?`
const NUMBER = `\\d{1,3}(?:,\\d{3})+|(?:\\d+(?:\\.\\d+)?\\s*)?만${THOUSAND}${HUNDRED}${REST}|(?:\\d+(?:\\.\\d+)?\\s*)?천${HUNDRED}${REST}|\\d+`
// 앞에 숫자나 만, 천이 더 있으면 가격의 일부만 읽은 것이다.
const PRICE = new RegExp(`(?<![\\d.,]|[\\d][만천백]\\s*|[백십]|[가-힣](?=[만천]))(${NUMBER})\\s*원(씩|짜리|어치|정도|쯤)?(?![가-힣])`, 'g')
const COUNT = '(\\d{1,3}|한|두|세|네|다섯|여섯|일곱|여덟|아홉|열)\\s*(?:개|판|박스|봉지|봉|병|팩|단|마리|캔|통|근|모|포기|묶음|줄|장|켤레|권|벌|세트|잔|망|송이|상자|포|롤|자루)(?![가-힣])'
const WORDS = ['한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열']
const AFTER = new RegExp(`^\\s*(?:[xX*×]\\s*(\\d{1,3})(?!\\d)|${COUNT})`)
const BEFORE = new RegExp(`(?:^|\\s)${COUNT}\\s*$`)
const TIMES = new RegExp(`(?:^|\\s)(?:${COUNT}|(\\d{1,3}))\\s*[xX*×]\\s*$`)
const MAX = 100_000_000

function value(text: string): number {
  const t = text.replace(/[\s,]/g, '')
  if (/^\d+$/.test(t)) return Number(t)
  let sum = Number(t.match(/[만천백](\d+)$/)?.[1] ?? 0)
  for (const [, n, unit] of t.matchAll(/([\d.]*)([만천백])/g)) sum += Number(n || 1) * { 만: 10000, 천: 1000, 백: 100 }[unit]!
  return Math.round(sum)
}
const counted = (s: string) => (WORDS.includes(s) ? WORDS.indexOf(s) + 1 : Number(s))

/** unit 적힌 가격, count 곱할 개수. from~to는 글에서 숫자와 '원'이 있는 자리 */
export type Price = { unit: number; count: number; from: number; to: number }

/** 가격이 없거나 어느 것인지 알 수 없으면 null */
export function priceOf(text: string): Price | null {
  if (/할인|쿠폰|적립/.test(text)) return null
  const found = [...text.matchAll(PRICE)]
  // 3,000원~5,000원은 많은 쪽으로 본다.
  const range = found.length === 2 && /^\s*[~-]\s*$/.test(text.slice(found[0].index + found[0][0].length, found[1].index))
  if (found.length !== 1 && !range) return null
  const m = found.at(-1)!
  const unit = value(m[1])
  const after = text.slice(m.index + m[0].length).match(AFTER)
  // '5개 4,500원'은 합친 가격이고, '5개 900원씩'과 '5개 x 900원'은 한 개 가격이다.
  const before = text.slice(0, m.index).match(m[2] === '씩' ? BEFORE : TIMES)
  const count = after ? counted(after[1] ?? after[2]) : before ? counted(before[1] ?? before[2]) : 1
  if (!unit || !count || unit * count >= MAX) return null
  return { unit, count, from: m.index, to: m.index + m[0].length - (m[2]?.length ?? 0) }
}

export const amountOf = (text: string): number | null => { const p = priceOf(text); return p && p.unit * p.count }
/** 가격을 뺀 이름. 가격만 고친 것을 같은 것으로 알아보는 데도 쓴다 */
export function nameOf(text: string): string {
  const p = priceOf(text)
  if (!p) return text
  const rest = text.slice(p.to).replace(/^(?:씩|짜리|어치|정도|쯤)/, '')
  return (text.slice(0, p.from) + rest).replace(/\(\s*\)/, '').replace(/\s+/g, ' ').trim() || text
}

/** 글에 적힌 개수. 없으면 null */
export const countIn = (text: string) => text.match(new RegExp(`(?:^|\\s|원)(${COUNT.replace('(', '(?:')})`))?.[1] ?? null

export const won = (n: number) => `${n.toLocaleString('en-US')}원`
/** 3200, 3,200원, 3천원을 읽는다. 아니면 null */
export function readWon(raw: string): number | null {
  const text = raw.trim().replace(/\s*원$/, '')
  const p = priceOf(`${text}원`)
  return p && p.from === 0 ? p.unit : null
}
/** 적힌 가격을 바꾸거나 뒤에 붙인다. null이면 가격을 뺀다 */
export function withPrice(text: string, unit: number | null): string {
  const p = priceOf(text)
  if (unit === null) return nameOf(text)
  return p ? text.slice(0, p.from) + won(unit) + text.slice(p.to) : `${text} ${won(unit)}`
}

/** picked 챙긴 것의 합계, all 모두의 합계, missing 가격이 없는 것의 수 */
export type Total = { picked: number; all: number; missing: number }
/** 가격을 적은 것이 하나도 없으면 null */
export function totalOf(items: { text: string; done: boolean }[]): Total | null {
  const out: Total = { picked: 0, all: 0, missing: 0 }
  for (const { text, done } of items) {
    const amount = amountOf(text)
    if (amount === null) { out.missing++; continue }
    out.all += amount
    if (done) out.picked += amount
  }
  return out.missing === items.length ? null : out
}
