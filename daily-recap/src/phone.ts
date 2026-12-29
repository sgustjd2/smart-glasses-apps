// 폰 화면. 안경에서 줄인 것을 모두 보여 준다.
import { type GlassesView, type Recap, sectionsOf } from './recap.ts'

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
  $('loading').hidden = true
  $('app').hidden = false
  let painted = ''

  return {
    render(recap: Recap | undefined, view: GlassesView) {
      setText('hint', view.hint.trim())
      const sections = recap ? sectionsOf(recap) : []
      setText('empty', sections.length ? '' : view.body.replaceAll('\n', ' '))
      // 1초마다 불리므로 보이는 것이 바뀔 때만 다시 그린다.
      const key = JSON.stringify(sections)
      if (key === painted) return
      painted = key
      $('sections').replaceChildren(...sections.map((s) => make('section', 'panel',
        make('p', 'sub', s.label),
        make('p', 'title', s.line),
        ...(s.key !== 'line' && s.detail.length ? [make('ul', 'list', ...s.detail.map((d) => make('li', 'item', make('div', 'item-main', d))))] : []),
      )))
    },
  }
}
