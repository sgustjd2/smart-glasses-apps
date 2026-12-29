// 폰 화면. 볼 통화를 고르고 금액표를 본다.
import { CURRENCIES, type Currency, type Rates } from './rates.ts'
import { amounts, amountText, type GlassesView } from './view.ts'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const setText = (id: string, text: string) => { if ($(id).textContent !== text) $(id).textContent = text }
/** 본문을 한 줄씩 그린다. 밝게 볼 줄이 정해져 있으면 나머지는 흐리게 */
function setLines(id: string, body: string, focus?: number) {
  const el = $(id)
  const key = `${focus}\n${body}`
  if (el.dataset.key === key) return
  el.dataset.key = key
  el.replaceChildren(...(body ? body.split('\n') : []).map((text, i) => Object.assign(document.createElement('div'), { textContent: text, className: focus === undefined || focus === i ? '' : 'sub' })))
}

const make = (tag: string, className: string, ...children: (Node | string)[]) => {
  const el = document.createElement(tag)
  el.className = className
  el.append(...children)
  return el
}
/** 1초마다 불리므로 보이는 것이 바뀔 때만 다시 그린다 */
function paint(id: string, key: unknown, nodes: () => Node[]) {
  const el = $(id)
  const json = JSON.stringify(key)
  if (el.dataset.key === json) return
  el.dataset.key = json
  el.replaceChildren(...nodes())
}

export function createPhone(choose: (code: string) => void) {
  const select = $<HTMLSelectElement>('currency')
  select.append(new Option('자동(폰의 시간대)', ''), ...CURRENCIES.map((c) => new Option(c.name, c.code)))
  select.addEventListener('change', () => choose(select.value))
  let shown = ''
  $('app').hidden = false

  return {
    render(pick: string, here: Currency | undefined, currency: Currency, rates: Rates | null, view: GlassesView, page: number) {
      // 안경에서 보는 장의 첫 금액을 크게 둔다.
      const first = rates?.won[currency.code] ? amounts(rates.won[currency.code], page)[0] : undefined
      const big = first ? Math.round(first.won).toLocaleString('ko-KR') : ''
      setText('as-of', first ? `${new Date(rates!.at).getMonth() + 1}/${new Date(rates!.at).getDate()} 환율` : '')
      setText('now-status', first ? currency.name : view.status)
      paint('hero', first && [first, currency.unit], () => (!first ? [] : [
        make('p', 'sub num', `${amountText(first.amount)}${currency.unit}`),
        // 자릿수가 많으면 좁은 폰에서 숫자가 끊기지 않게 작게 둔다.
        make('p', big.length > 11 ? 'title num' : big.length > 8 ? 'hero-num long' : 'hero-num', big, make('small', '', '원')),
      ]))
      setLines('now-body', first ? '' : view.body, view.focus)
      setText('now-hint', view.hintBright ? view.hint : '')
      if (document.activeElement !== select) select.value = pick
      setText('auto-note', pick ? '' : here ? `폰의 시간대로 고른 통화: ${here.name}` : '폰의 시간대로는 나라를 알 수 없어 미국 달러를 보여 줍니다. 볼 통화를 골라 주세요.')
      const won = rates?.won[currency.code]
      const key = `${currency.code} ${won}`
      if (key === shown) return
      shown = key
      $('table').hidden = !won
      $('amounts').replaceChildren(...(won ? [0, 1, 2].flatMap((page) => amounts(won, page)) : []).map((a) => {
        const tr = document.createElement('tr')
        tr.append(...[`${amountText(a.amount)}${currency.unit}`, `${Math.round(a.won).toLocaleString('ko-KR')}원`].map((text) => Object.assign(document.createElement('td'), { textContent: text })))
        return tr
      }))
    },
    saved(ok: boolean) {
      setText('save-status', ok ? '' : '폰에 저장하지 못했습니다. 앱을 닫으면 고른 통화가 사라질 수 있습니다.')
    },
  }
}
