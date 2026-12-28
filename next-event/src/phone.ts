// 폰 화면. 캘린더를 한 번 연결하고, 다가오는 일정을 본다. 일정을 직접 넣는 칸은 없다.
import { type Agenda, upcoming } from './events.ts'
import { clock, timeText } from './view.ts'

type Host = { changed(): void }

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const setText = (id: string, text: string) => { if ($(id).textContent !== text) $(id).textContent = text }
function el<K extends keyof HTMLElementTagNameMap>(tag: K, text: string, className = '') {
  const e = document.createElement(tag)
  e.textContent = text
  if (className) e.className = className
  return e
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
      setText('none', agenda.connected && agenda.at && !list.length ? '일주일 안에 일정이 없습니다.' : '')
      const key = JSON.stringify([list, new Date(now).toDateString()])
      if (key === drawn) return
      drawn = key
      $('events').replaceChildren(...list.map((event) => {
        const item = el('li', '')
        item.append(el('p', event.title, 'state'), el('p', [timeText(event, now), event.place].filter(Boolean).join(' · ')))
        if (event.memo) item.append(el('p', event.memo, 'note memo'))
        return item
      }))
    },
  }
}
