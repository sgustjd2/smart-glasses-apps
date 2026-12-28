// 폰 화면. 안경과 같은 요약과 앞으로의 시간별 예보를 보여 준다.
import { ahead, type Board, type GlassesView, WET_MM } from './view.ts'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const setText = (id: string, text: string) => { if ($(id).textContent !== text) $(id).textContent = text }
/** 본문을 한 줄씩 그린다. 밝게 볼 줄이 정해져 있으면 나머지는 흐리게 */
function setLines(id: string, body: string, focus?: number) {
  const el = $(id)
  const key = `${focus}\n${body}`
  if (el.dataset.key === key) return
  el.dataset.key = key
  el.replaceChildren(...body.split('\n').map((text, i) => Object.assign(document.createElement('div'), { textContent: text, className: focus === undefined || focus === i ? '' : 'sub' })))
}
const HOUR = 3_600_000

export function createPhone(refresh: () => void) {
  let shown = ''
  $('refresh').addEventListener('click', refresh)
  $('app').hidden = false

  return {
    render(board: Board | null, view: GlassesView) {
      setText('now-status', view.status)
      setLines('now-body', view.body, view.focus)
      setText('now-hint', view.hintBright ? view.hint : '')
      const hours = board ? ahead(board.forecast, Date.now()) : []
      const key = JSON.stringify(hours)
      if (key === shown) return
      shown = key
      $('hours').replaceChildren(...hours.map((h) => {
        const tr = document.createElement('tr')
        const cells = [`${new Date(h.end - HOUR).getHours()}시`, `${Math.round(h.temp)}도`, h.chance === null ? '-' : `${h.chance}%`, h.mm >= WET_MM ? `${h.snow ? '눈' : '비'} ${h.mm.toFixed(1)}mm` : '-']
        tr.append(...cells.map((text) => Object.assign(document.createElement('td'), { textContent: text })))
        return tr
      }))
    },
  }
}
