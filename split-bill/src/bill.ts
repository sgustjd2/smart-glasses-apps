// 금액을 나누는 규칙
export const UNITS = [1, 10, 100, 1000]
export const PEOPLE_MAX = 99
const TOTAL_MAX = 100_000_000

/** total 모두 낸 금액, unit 한 사람 몫을 맞추는 단위 */
/** paidAt 이때까지의 결제는 이미 보았다, touchedAt 사람이 마지막으로 고친 때 */
export type Bill = { total: number; people: number; unit: number; paidAt: number; touchedAt: number }
export const EMPTY: Bill = { total: 0, people: 2, unit: 100, paidAt: 0, touchedAt: 0 }
/** 카드 문자로 알게 된 결제. at은 문자를 받은 때 */
export type Payment = { total: number; shop: string; at: number }
/** 오래된 결제는 저절로 채우지 않는다 */
const RECENT_MS = 3 * 3600_000
/** 사람이 고친 지 이만큼 안 됐으면 계산하는 중이다 */
const BUSY_MS = 30 * 60_000

export function parseBill(raw: string): Bill {
  if (!raw) return EMPTY
  const v = JSON.parse(raw) as Bill
  if (!Number.isInteger(v?.total) || !Number.isInteger(v.people) || !UNITS.includes(v.unit)) throw new Error('저장된 내용을 읽을 수 없음')
  return { total: v.total, people: withPeople(v, v.people).people, unit: v.unit, paidAt: v.paidAt ?? 0, touchedAt: v.touchedAt ?? 0 }
}

/** each 다른 사람이 보낼 금액, payer 계산한 사람이 내는 금액. 남는 돈은 계산한 사람이 낸다 */
export function split({ total, people, unit }: Bill): { each: number; payer: number } {
  const each = Math.floor(total / people / unit) * unit
  return { each, payer: total - each * (people - 1) }
}

/** seenAt 이때까지의 결제는 다시 채우지 않는다 */
export const fromPayment = (b: Bill, p: Payment, seenAt = p.at): Bill => ({ ...b, total: p.total, paidAt: Math.max(b.paidAt, seenAt) })
/** 아직 채우지 않은 새 결제. payments는 새것부터 */
export const newPayment = (b: Bill, payments: Payment[], now: number): Payment | undefined => payments.find((p) => p.at > b.paidAt && now - p.at < RECENT_MS)
/** 새 결제가 있으면 채운다. 계산하는 중이면 그대로 둔다 */
export function autoFill(b: Bill, payments: Payment[], now: number): Bill {
  const p = newPayment(b, payments, now)
  return p && (!b.total || now - b.touchedAt >= BUSY_MS) ? fromPayment(b, p) : b
}

export const withPeople = (b: Bill, people: number): Bill => ({ ...b, people: Math.min(PEOPLE_MAX, Math.max(2, people)) })
export const nextUnit = (b: Bill): Bill => ({ ...b, unit: UNITS[(UNITS.indexOf(b.unit) + 1) % UNITS.length] })

export const won = (n: number) => `${n.toLocaleString('en-US')}원`
/** 84000, 84,000원, 8만4천원을 읽는다. 아니면 null */
export function readWon(raw: string): number | null {
  const text = raw.replace(/[\s,]/g, '').replace(/원$/, '')
  const m = text.match(/^(?:(\d+(?:\.\d+)?)?(만))?(?:(\d)?(천))?(?:(\d)?(백))?(\d+)?$/)
  if (!text || !m) return null
  const part = (n: string | undefined, unit: string | undefined, size: number) => (unit ? Number(n ?? 1) * size : 0)
  const sum = Math.round(part(m[1], m[2], 10000) + part(m[3], m[4], 1000) + part(m[5], m[6], 100) + Number(m[7] ?? 0))
  return sum > 0 && sum < TOTAL_MAX ? sum : null
}

/** 카톡에 붙여넣을 글 */
export function message(b: Bill): string {
  const { each } = split(b)
  return `총 ${won(b.total)}, ${b.people}명\n한 사람 ${won(each)}씩 보내 주세요.`
}
