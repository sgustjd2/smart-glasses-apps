// 폰 화면. 서버가 준 택배를 보여 준다. 직접 넣는 칸은 없다.
import { CARRIERS, isDone, type Parcel } from './parcels.ts'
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
const box = (tag: keyof HTMLElementTagNameMap, className: string, ...children: (Node | string)[]) => {
  const e = el(tag, '', className)
  e.append(...children)
  return e
}

const nameOf = (p: Parcel) => p.name || CARRIERS[p.carrier]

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
      const b = el('button', text, 'btn btn-text')
      b.type = 'button'
      b.ariaLabel = label
      b.dataset.key = name
      b.addEventListener('click', onClick)
      return b
    }
    // 안경에 띄운 택배의 상태를 위에 둔다.
    const current = parcels.find((p) => p.id === shown)
    $('now').hidden = !current
    $('now').replaceChildren(...(current ? [
      el('p', stateText(current, now), 'title'),
      el('p', [nameOf(current), current.status.place].filter(Boolean).join(' · '), 'sub'),
      el('p', `오는 택배 ${parcels.filter((p) => !isDone(p)).length}개`, 'sub num'),
    ] : []))
    $('parcels').replaceChildren(...parcels.map((p) => {
      const s = p.status
      const name = nameOf(p)
      const meta = [stateText(p, now), s.place, s.time === null ? '' : when(s.time, now)].filter(Boolean).join(' · ')
      // 화면을 읽어 주는 기능에도 상태가 들리게 한다.
      const choose = button('', `${name}, ${meta}, 안경에 띄우기`, `choose:${p.id}`, () => host.choose(p.id))
      choose.className = 'pick'
      choose.append(el('div', name), el('div', meta, 'sub num'))
      choose.setAttribute('aria-pressed', String(p.id === shown))
      const remove = button(armed === p.id ? '한 번 더 누르면 숨김' : '숨기기', `${nameOf(p)} 숨기기`, `remove:${p.id}`, () => {
        if (armed !== p.id) { armed = p.id; return draw() }
        armed = null
        host.remove(p.id)
      })
      remove.dataset.armed = ''
      if (armed === p.id) remove.className = 'btn btn-danger'
      const item = el('li', '', 'item stack')
      if (p.id === shown) item.setAttribute('aria-current', 'true')
      item.append(choose)
      if (s.text) item.append(el('p', s.text, 'note'))
      if (p.error) item.append(el('p', `${p.error}.`, 'danger sub'))
      item.append(el('p', `${CARRIERS[p.carrier]} ${p.number}`, 'note'), box('div', 'tools', remove))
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
      setText('as-of', at !== null ? `${new Date(at!).toTimeString().slice(0, 5)} 기준` : '')
      setText('server', error ? `${error}. 컴퓨터와 Tailscale이 켜져 있는지 확인하세요.` : '')
      setText('none', parcels.length || at === null ? '' : '오는 택배가 없습니다. 택배 문자를 받으면 저절로 나옵니다.')
      draw()
    },
  }
}
