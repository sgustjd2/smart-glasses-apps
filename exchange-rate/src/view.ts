// 안경에 띄울 글을 만든다. 첫 장은 작은 금액, 다음 장은 큰 금액이다.
import type { Currency, Rates } from './rates.ts'
import { oneLine } from './text.ts'

/** hint가 있으면 제목 대신 띄운다. focus는 밝게 보일 줄(없으면 모두), paragraph는 여러 줄로 넘기는 글 */
export type GlassesView = { status: string; body: string; hint: string; hintBright: boolean; focus?: number; paragraph?: boolean }

/** 환율이 이보다 오래전 것이면 밝게 알린다 */
export const OLD_MS = 3 * 24 * 60 * 60_000
const STEPS = [[1, 5, 10], [50, 100, 300], [500, 1000]]

/** 가장 작은 금액. 원화로 500원 이상이 되는 10의 거듭제곱 */
export const unitOf = (won: number) => 10 ** Math.max(0, Math.ceil(Math.log10(500 / won) - 1e-9))

const number = (n: number) => Math.round(n).toLocaleString('ko-KR')
const day = (at: number) => { const d = new Date(at); return `${d.getMonth() + 1}/${d.getDate()}` }

export const amounts = (won: number, page: number) => STEPS[page].map((step) => { const amount = step * unitOf(won); return { amount, won: amount * won } })
export const amountText = (n: number) => n.toLocaleString('ko-KR')

type Input = { currency: Currency; rates: Rates | null; page: number; now: number; error: string }

export function glassesView({ currency, rates, page, now, error }: Input): GlassesView {
  const won = rates?.won[currency.code]
  if (!rates || !won) return { status: currency.name, body: error || (rates ? '이 통화의 환율이 없습니다' : '환율을 받는 중입니다'), hint: error ? '누르면 다시 받기' : ' ', hintBright: false }
  const old = now - rates.at >= OLD_MS
  const hint = error || (old ? `${day(rates.at)} 환율 · 오래됨 · 누르면 다시` : ' ')
  return {
    status: `${currency.name} · ${day(rates.at)} 환율 · ${page + 1}/${STEPS.length}`,
    body: amounts(won, page).map((a) => oneLine(`${amountText(a.amount)}${currency.unit} = ${number(a.won)}원`)).join('\n'),
    hint: oneLine(hint), hintBright: old,
  }
}

export const move = (page: number) => (page + 1) % STEPS.length
