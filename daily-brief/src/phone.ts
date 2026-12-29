// 폰 화면. 안경과 같은 내용을 보여 준다.
import type { GlassesView } from './brief.ts'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const setText = (id: string, text: string) => { if ($(id).textContent !== text) $(id).textContent = text }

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
  $('refresh').addEventListener('click', refresh)
  $('loading').hidden = true
  $('app').hidden = false

  return {
    render(view: GlassesView) {
      const { asOf, next, rows } = view.phone!
      setText('as-of', asOf)
      $('now').hidden = !next
      paint('now', next, () => (!next ? [] : [
        make('p', 'hero-num', next.big),
        make('p', 'sub', next.when),
        make('p', 'title', next.title),
        ...(next.note ? [make('p', 'sub', next.note)] : []),
      ]))
      $('now-body').hidden = !rows.length
      paint('now-body', rows, () => rows.map(([label, text]) => make('li', 'item', make('div', 'item-main', make('div', 'sub', label), make('div', '', text)))))
      setText('now-hint', view.hint.trim())
    },
  }
}
