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
      setText('now-body', view.body)
      setText('now-hint', view.hint)
    },
  }
}
