// 폰 화면. 작업을 모두 본다. 보내거나 바꾸는 것은 없다.
import { ago, type Job, LABEL } from './jobs.ts'
import type { GlassesView } from './view.ts'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const setText = (id: string, text: string) => { if ($(id).textContent !== text) $(id).textContent = text }

export function createPhone(refresh: () => void) {
  $('refresh').addEventListener('click', refresh)
  $('app').hidden = false
  let shown = ''

  return {
    render(jobs: Job[] | null, view: GlassesView) {
      setText('now-status', view.status)
      setText('now-body', view.body)
      const now = Date.now()
      const rows = (jobs ?? []).map((j) => [LABEL[j.state], j.name, `(${j.folder})`, ago(j.since, now)].filter(Boolean).join(' '))
      const key = JSON.stringify(rows)
      if (key === shown) return
      shown = key
      $('list').replaceChildren(...rows.map((text) => Object.assign(document.createElement('li'), { textContent: text })))
    },
  }
}
