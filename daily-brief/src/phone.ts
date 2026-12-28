// 폰 화면. 안경과 같은 내용을 보여 준다.
import type { GlassesView } from './brief.ts'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const setText = (id: string, text: string) => { if ($(id).textContent !== text) $(id).textContent = text }

export function createPhone(refresh: () => void) {
  $('refresh').addEventListener('click', refresh)
  $('loading').hidden = true
  $('app').hidden = false

  return {
    render(view: GlassesView) {
      setText('now-status', view.status)
      // 이름표와 값으로 나눠 보여 준다. 이름표와 겹치는 앞말은 뺀다.
      const rows = $('now-body')
      const key = view.body
      if (rows.dataset.key !== key) {
        rows.dataset.key = key
        rows.replaceChildren(...view.body.split('\n').flatMap((line, i) => {
          const label = view.labels?.[i] ?? ''
          return [
            Object.assign(document.createElement('dt'), { textContent: label }),
            Object.assign(document.createElement('dd'), { textContent: line.replace(/^(할 일|AI) /, '') }),
          ]
        }))
      }
      setText('now-hint', view.hint)
    },
  }
}
