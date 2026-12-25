// 카드 승인 문자에서 금액과 가게를 읽는다.
import type { Payment } from '../src/bill.ts'

/** 단축어가 보낼 문자를 고르는 말. 화면의 안내와 같아야 한다 */
export const TRIGGER = '승인'
// 내가 방금 쓴 돈이 아닌 문자
const OTHER = /거절|실패|인증번호|청구|결제일|명세|국외발신|국제발신/
const FOREIGN = /\b(?:USD|JPY|EUR|CNY|GBP|THB|VND|TWD|HKD|AUD|CAD)\b/
const REST = /(?:누적|잔액|한도|합계)[^\d\n]{0,6}[\d,]+\s*원?/g

/** 카드 승인이 아니면 null. cancel이면 취소된 결제다. at은 문자를 받은 때 */
export function readCard(raw: string, at: number): (Payment & { cancel: boolean }) | null {
  if (!raw.includes(TRIGGER) || OTHER.test(raw) || FOREIGN.test(raw)) return null
  const text = raw.normalize('NFC').replace(REST, ' ')
  const total = Number(text.match(/(\d[\d,]*)\s*원/)?.[1].replace(/,/g, '') ?? 0)
  if (!total) return null
  const shop = text.match(/\d{1,2}[/.]\d{1,2}\s+\d{1,2}:\d{2}\s*([^\n]*\S)/)?.[1].trim().slice(0, 20) ?? ''
  return { total, shop, at, cancel: /취소/.test(text) }
}
