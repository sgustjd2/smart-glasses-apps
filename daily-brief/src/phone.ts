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
      const { asOf, weather, next, news } = view.phone!
      setText('as-of', asOf)
      $('now').hidden = !next
      paint('now', next, () => (!next ? [] : [
        make('p', 'sub', next.when),
        make('p', 'hero-num', next.big),
        make('p', 'title', next.title),
      ]))
      // 이름표와 값으로 나눠 보여 준다. 이름표와 겹치는 앞말은 뺀다. 위에 크게 둔 일정은 다시 적지 않는다.
      // 이름표가 없으면 본문은 한 문장의 안내라 나누지 않는다.
      const lines = view.labels?.length ? view.body.split('\n') : [view.body.replace('\n', ' ')]
      const rows = lines.map((line, i) => [view.labels?.[i] ?? '', line.replace(/^(할 일|AI) /, '')])
        .filter(([label]) => !(next && label === '일정') && label !== '뉴스')
      if (weather) rows.push(['날씨', weather])
      // 폰에서는 제목을 자르지 않고 다 보여 준다.
      if (news) rows.push(['뉴스', news])
      paint('now-body', rows, () => rows.map(([label, text]) => make('li', 'item', make('div', 'item-main', ...(label ? [make('div', 'sub', label)] : []), make('div', '', text)))))
      setText('now-hint', view.hint.trim())
    },
  }
}
