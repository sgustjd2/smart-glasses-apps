// 폰 화면. 캘린더를 한 번 연결하고, 다가오는 일정을 본다. 일정을 직접 넣는 칸은 없다.
import { type Agenda, type CalendarEvent, nextOf, upcoming } from './events.ts'
import { clock, dayName, leftText, timeText } from './view.ts'

type Host = { changed(): void }

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const setText = (id: string, text: string) => { if ($(id).textContent !== text) $(id).textContent = text }
function el<K extends keyof HTMLElementTagNameMap>(tag: K, text: string, className = '') {
  const e = document.createElement(tag)
  e.textContent = text
  if (className) e.className = className
  return e
}

/** 남은 시간을 크게. 숫자는 크게, 단위는 작게. 숫자가 없는 말은 제목 크기로 둔다 */
function leftValue(value: string) {
  if (!/\d/.test(value) || value.includes('/')) return el('p', value, 'title')
  const box = el('p', '', 'hero-num')
  box.append(...(value.match(/\d+|\D+/g) ?? []).map((part) => (/\d/.test(part) ? part : el('small', part))))
  return box
}
function hero(event: CalendarEvent, now: number) {
  const parts = leftText(event, now).split(' · ')
  const label = event.allDay ? dayName(Math.max(event.start, now), now) : parts.length > 1 ? parts[0] : event.start > now ? '시작까지' : '지금'
  const nodes = [el('p', label, 'sub'), leftValue(event.allDay ? '종일' : parts[parts.length - 1]), el('p', event.title, 'title'), el('p', [timeText(event, now), event.place].filter(Boolean).join(' · '), 'sub num')]
  if (event.memo) nodes.push(el('p', event.memo, 'note memo'))
  return nodes
}

export function createPhone(host: Host) {
  let drawn = ''
  /** 한 번 더 누르면 연결을 끊는다 */
  let armed = false
  const input = $<HTMLInputElement>('url')
  const off = $<HTMLButtonElement>('disconnect')
  $('app').hidden = false

  $<HTMLFormElement>('connect').addEventListener('submit', async (e) => {
    e.preventDefault()
    const button = $<HTMLButtonElement>('submit')
    button.disabled = true
    setText('connect-status', '캘린더를 읽는 중입니다.')
    try {
      const response = await fetch('/api/calendar', { method: 'PUT', body: input.value, signal: AbortSignal.timeout(30_000) })
      const { error } = await response.json()
      setText('connect-status', error ? `${error}.` : '')
      if (!error) input.value = ''
    } catch {
      setText('connect-status', '컴퓨터의 서버에 연결되지 않습니다.')
    }
    button.disabled = false
    host.changed()
  })
  const disarm = () => { armed = false; off.textContent = '연결 끊기' }
  off.addEventListener('click', async () => {
    if (!armed) { armed = true; off.textContent = '한 번 더 누르면 끊기'; return }
    disarm()
    await fetch('/api/calendar', { method: 'DELETE' }).catch(() => {})
    setText('connect-status', '')
    host.changed()
  })
  off.addEventListener('blur', disarm)

  return {
    render(agenda: Agenda | null, error: string) {
      const now = Date.now()
      setText('server', error ? `${error}. 컴퓨터와 Tailscale이 켜져 있는지 확인하세요.` : agenda?.error ? `${agenda.error}${agenda.at ? `. ${clock(agenda.at)}에 읽은 일정입니다` : ''}.` : '')
      if (!agenda) return
      $('connect').hidden = agenda.connected
      $('connected').hidden = !agenda.connected
      const list = upcoming(agenda.events, now)
      // 안경이 처음 보여 주는 일정을 위에 크게 둔다.
      const next = agenda.connected ? nextOf(list, now) : undefined
      setText('as-of', agenda.at ? `${clock(agenda.at)} 기준` : '')
      setText('none', agenda.connected && agenda.at && !list.length ? '일주일 안에 일정이 없습니다.' : '')
      const key = JSON.stringify([list, new Date(now).toDateString(), next && leftText(next, now), next?.id, next && next.start > now])
      if (key === drawn) return
      drawn = key
      $('now').hidden = !next
      $('now').replaceChildren(...(next ? hero(next, now) : []))
      const rest = list.filter((event) => event !== next)
      $('later-title').hidden = !next || !rest.length
      $('events').replaceChildren(...rest.map((event) => {
        const main = el('div', '', 'item-main')
        main.append(el('div', event.title), el('div', [timeText(event, now), event.place].filter(Boolean).join(' · '), 'sub num'))
        if (event.memo) main.append(el('p', event.memo, 'note memo'))
        const item = el('li', '', 'item')
        item.append(main)
        return item
      }))
    },
  }
}
