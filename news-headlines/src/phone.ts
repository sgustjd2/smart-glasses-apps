// 폰 화면. 제목을 모두 보여 준다.
import { ago, type GlassesView, type News } from './news.ts'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const setText = (id: string, text: string) => { if ($(id).textContent !== text) $(id).textContent = text }
const make = (tag: string, className: string, ...children: (Node | string)[]) => {
  const el = document.createElement(tag)
  el.className = className
  el.append(...children)
  return el
}

export function createPhone(refresh: () => void) {
  $('refresh').addEventListener('click', refresh)
  let painted = ''

  return {
    render(news: News | undefined, view: GlassesView) {
      const items = news?.items ?? []
      setText('status', items.length ? view.status.replace(/^뉴스 · /, '') : '')
      setText('empty', items.length ? '' : view.title.replaceAll('\n', ' '))
      const now = Date.now()
      const rows = items.map((i) => [i.title, [i.press, ago(i.at, now)].filter(Boolean).join(' · ')])
      // 1초마다 불리므로 보이는 것이 바뀔 때만 다시 그린다.
      $('list').hidden = !rows.length
      const key = JSON.stringify(rows)
      if (key === painted) return
      painted = key
      $('list').replaceChildren(...rows.map(([title, from]) => make('li', 'item', make('div', 'item-main', make('div', '', title), make('div', 'sub', from)))))
    },
  }
}
