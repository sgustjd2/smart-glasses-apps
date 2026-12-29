// 폰 화면. 안경과 같은 요약과 앞으로의 시간별 예보를 보여 준다.
import { advice, dustLine, worstOf } from './air.ts'
import { ahead, type Board, type GlassesView, summary, WET_MM } from './view.ts'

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
const HOUR = 3_600_000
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

export function createPhone(refresh: () => void) {
  let shown = ''
  $('refresh').addEventListener('click', refresh)
  $('app').hidden = false

  return {
    render(board: Board | null, view: GlassesView) {
      const now = Date.now()
      const s = board && ahead(board.forecast, now).length ? summary(board.forecast, now) : undefined
      const temp = s ? Math.round(board!.forecast.temp) : 0
      setText('as-of', board ? `${new Date(board!.at).toTimeString().slice(0, 5)} 기준` : '')
      setText('now-status', s || view.status === '비 알림' ? '' : view.status)
      $('now-status').hidden = !$('now-status').textContent
      // 아직 비가 오지 않고 첫 비가 1시간 넘게 남았으면 그 시각을 크게 둔다.
      const first = s && !board!.forecast.wet ? ahead(board!.forecast, now).find((h) => h.mm >= WET_MM) : undefined
      const from = first && first.end - HOUR > now ? new Date(first.end - HOUR) : undefined
      // 안경에서 시간별 장을 넘겨도 폰 위쪽에는 늘 요약을 둔다. 시간별은 아래 표에 있다.
      const day = from && from.getDate() !== new Date(now).getDate() ? '내일' : ''
      paint('hero', s && [s, temp, from?.getTime(), day, board!.forecast.air], () => (!s ? [] : [
        ...(from
          ? [...(day ? [make('p', 'sub', day)] : []), make('p', 'hero-num', `${from.getHours()}`, make('small', '', '시')), make('p', 'title', `쯤부터 ${first!.snow ? '눈' : '비'}`)]
          : [make('p', 'title head', s.head)]),
        make('p', 'sub', [`지금 ${temp}도`, s.chance === null ? '' : `강수 확률 최대 ${s.chance}%`].filter(Boolean).join(' · ')),
        ...(board!.forecast.air ? [make('p', 'sub', dustLine(board!.forecast.air))] : []),
        // 챙길 것은 따로 한 줄에 둔다.
        ...(advice(s.umbrella, board!.forecast.air) ? [make('p', 'sub', advice(s.umbrella, board!.forecast.air))] : []),
      ]))
      setLines('now-body', s ? '' : view.body, view.focus)
      setText('now-hint', view.hintBright ? view.hint : '')
      const hours = board ? ahead(board.forecast, Date.now()) : []
      const key = JSON.stringify(hours)
      if (key === shown) return
      shown = key
      $('hourly').hidden = !hours.length
      $('hours').replaceChildren(...hours.map((h) => {
        const tr = document.createElement('tr')
        const cells = [`${new Date(h.end - HOUR).getHours()}시`, `${Math.round(h.temp)}도`, h.chance === null ? '-' : `${h.chance}%`, h.mm >= WET_MM ? `${h.snow ? '눈' : '비'} ${h.mm.toFixed(1)}mm` : '-', h.air ? worstOf(h.air) : '-']
        tr.append(...cells.map((text) => Object.assign(document.createElement('td'), { textContent: text })))
        return tr
      }))
    },
  }
}
