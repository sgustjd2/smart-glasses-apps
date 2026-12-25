// 폰 화면. 금액, 인원, 단위를 정한다.
import { type Bill, fromPayment, message, type Payment, readWon, split, UNITS, withPeople, won } from './bill.ts'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const setText = (id: string, text: string) => { if ($(id).textContent !== text) $(id).textContent = text }

export function createPhone(getBill: () => Bill, commit: (next: Bill) => void) {
  const total = $<HTMLInputElement>('total')
  const people = $<HTMLInputElement>('people')
  const units = UNITS.map((unit) => {
    const b = document.createElement('button')
    b.type = 'button'
    b.textContent = won(unit)
    b.addEventListener('click', () => commit({ ...getBill(), unit }))
    return b
  })
  $('units').append(...units)
  if (getBill().total) total.value = won(getBill().total)

  total.addEventListener('input', () => {
    const read = readWon(total.value)
    setText('total-error', total.value.trim() && read === null ? '84000이나 8만4천원처럼 적어 주세요.' : '')
    commit({ ...getBill(), total: read ?? 0 })
  })
  total.addEventListener('blur', () => { if (getBill().total) total.value = won(getBill().total) })
  people.addEventListener('change', () => { commit(withPeople(getBill(), Math.trunc(Number(people.value)) || 2)); people.value = String(getBill().people) })
  $('less').addEventListener('click', () => commit(withPeople(getBill(), getBill().people - 1)))
  $('more').addEventListener('click', () => commit(withPeople(getBill(), getBill().people + 1)))
  $('copy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(message(getBill()))
      setText('copy-status', '복사했습니다. 카톡에 붙여넣으세요.')
    } catch {
      setText('copy-status', '복사하지 못했습니다. 위의 글을 길게 눌러 복사하세요.')
    }
  })
  $('app').hidden = false

  let shown: Bill | null = null
  let drawn = ''
  function renderPayments(b: Bill, payments: Payment[], server: boolean) {
    setText('server', server ? '' : '내 컴퓨터의 서버에 연결되지 않아 카드 결제가 저절로 들어오지 않습니다. 금액을 적으면 계산합니다.')
    setText('address', `${location.origin}/api/message`)
    const key = JSON.stringify([b.total, payments])
    if (key === drawn) return
    drawn = key
    $('recent').hidden = !payments.length
    $('payments').replaceChildren(...payments.map((p) => {
      const button = document.createElement('button')
      button.type = 'button'
      button.textContent = [p.shop, won(p.total), new Date(p.at).toTimeString().slice(0, 5)].filter(Boolean).join(' · ')
      button.setAttribute('aria-pressed', String(p.total === b.total))
      button.addEventListener('click', () => commit(fromPayment(getBill(), p, payments[0].at)))
      return button
    }))
  }
  return {
    render(b: Bill, payments: Payment[], server: boolean) {
      renderPayments(b, payments, server)
      if (b === shown) return
      if (b.total !== shown?.total && document.activeElement !== total) { total.value = b.total ? won(b.total) : ''; setText('total-error', '') }
      shown = b
      if (document.activeElement !== people) people.value = String(b.people)
      units.forEach((u, i) => u.setAttribute('aria-pressed', String(UNITS[i] === b.unit)))
      const { each, payer } = split(b)
      $('result').hidden = !b.total
      setText('each', each ? `한 사람 ${won(each)}` : '나눌 단위가 너무 큽니다')
      setText('payer', !each ? '더 작은 단위를 고르세요.' : payer === each ? '모두 같은 금액입니다.' : `계산한 사람은 ${won(payer)}입니다.`)
      setText('message', each ? message(b) : '')
      $('copy').hidden = !each
      setText('copy-status', '')
    },
    saved(ok: boolean) { setText('save-status', ok ? '' : '폰에 저장하지 못했습니다. 계산은 계속됩니다.') },
  }
}
