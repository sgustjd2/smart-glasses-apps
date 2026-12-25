// 폰 화면. 서버가 준 택배를 보여 준다. 직접 넣는 칸은 없다.
import { CARRIERS, type Parcel } from './parcels.ts'
import { stateText, when } from './view.ts'

type Host = { choose(id: string): void; remove(id: string): void }

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const setText = (id: string, text: string) => { if ($(id).textContent !== text) $(id).textContent = text }
function el<K extends keyof HTMLElementTagNameMap>(tag: K, text: string, className = '') {
  const e = document.createElement(tag)
  e.textContent = text
  if (className) e.className = className
  return e
}

export function createPhone(host: Host) {
  /** 한 번 더 누르면 지울 택배 */
  let armed: string | null = null
  let drawn = ''
  let last: [Parcel[], string | null] = [[], null]
  $('app').hidden = false
  setText('address', `${location.origin}/api/message`)

  function draw() {
    const [parcels, shown] = last
    const now = Date.now()
    const key = JSON.stringify([parcels, shown, armed, new Date(now).toDateString()])
    if (key === drawn) return
    drawn = key
    // 다시 그려도 누르던 자리를 잃지 않게 한다.
    const focused = (document.activeElement as HTMLElement | null)?.dataset.key
    const button = (text: string, label: string, name: string, onClick: () => void) => {
      const b = el('button', text)
      b.type = 'button'
      b.ariaLabel = label
      b.dataset.key = name
      b.addEventListener('click', onClick)
      return b
    }
    $('parcels').replaceChildren(...parcels.map((p) => {
      const choose = button(p.name, `${p.name} 안경에 띄우기`, `choose:${p.id}`, () => host.choose(p.id))
      choose.className = 'choose'
      choose.setAttribute('aria-pressed', String(p.id === shown))
      const remove = button(armed === p.id ? '한 번 더 누르면 숨김' : '숨기기', `${p.name} 숨기기`, `remove:${p.id}`, () => {
        if (armed !== p.id) { armed = p.id; return draw() }
        armed = null
        host.remove(p.id)
      })
      remove.dataset.armed = ''
      const s = p.status
      const item = el('li', '')
      item.append(choose, el('p', [stateText(p, now), s.place, s.time === null ? '' : when(s.time, now)].filter(Boolean).join(' · '), 'state'))
      if (s.text) item.append(el('p', s.text, 'note'))
      if (p.error) item.append(el('p', `${p.error}.`, 'error'))
      item.append(el('p', `${CARRIERS[p.carrier]} ${p.number}`, 'note'))
      const tools = el('div', '', 'tools')
      tools.append(remove)
      item.append(tools)
      return item
    }))
    if (focused) [...document.querySelectorAll<HTMLElement>('#parcels [data-key]')].find((e) => e.dataset.key === focused)?.focus({ preventScroll: true })
  }
  // 다른 곳을 누르면 취소한다.
  document.addEventListener('click', (e) => {
    if (armed !== null && (e.target as HTMLElement).dataset.armed === undefined) { armed = null; draw() }
  })

  return {
    render(parcels: Parcel[], shown: string | null, error: string, at: number | null) {
      last = [parcels, shown]
      setText('server', error ? `${error}. 컴퓨터와 Tailscale이 켜져 있는지 확인하세요.` : '')
      setText('none', parcels.length || at === null ? '' : '오는 택배가 없습니다. 택배 문자를 받으면 저절로 나옵니다.')
      draw()
    },
  }
}
