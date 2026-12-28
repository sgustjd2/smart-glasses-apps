// 폰 화면. 작업을 모두 본다. 보내거나 바꾸는 것은 없다.
import { ago, type Job, LABEL } from './jobs.ts'
import type { GlassesView } from './view.ts'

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

export function createPhone(refresh: () => void) {
  $('refresh').addEventListener('click', refresh)
  $('app').hidden = false
  let shown = ''

  return {
    render(jobs: Job[] | null, view: GlassesView) {
      setText('now-status', view.status)
      setLines('now-body', view.body, view.focus)
      const now = Date.now()
      const rows = (jobs ?? []).map((j) => [j.name, [LABEL[j.state], j.folder, ago(j.since, now)].filter(Boolean).join(' · ')])
      const key = JSON.stringify(rows)
      if (key === shown) return
      shown = key
      $('list').replaceChildren(...rows.map(([name, meta]) => {
        const li = document.createElement('li')
        li.append(Object.assign(document.createElement('div'), { textContent: name }), Object.assign(document.createElement('div'), { textContent: meta, className: 'note' }))
        return li
      }))
    },
  }
}
