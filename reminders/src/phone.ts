// 폰 화면. 남은 할 일을 모두 보고 완료한다.
import { dueText, type Task } from './tasks.ts'
import type { GlassesView } from './view.ts'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const CONFIRM_AFTER_MS = 600
const setText = (id: string, text: string) => { if ($(id).textContent !== text) $(id).textContent = text }
/** 본문을 한 줄씩 그린다. 밝게 볼 줄이 정해져 있으면 나머지는 흐리게 */
function setLines(id: string, body: string, focus?: number) {
  const el = $(id)
  const key = `${focus}\n${body}`
  if (el.dataset.key === key) return
  el.dataset.key = key
  el.replaceChildren(...body.split('\n').map((text, i) => Object.assign(document.createElement('div'), { textContent: text, className: focus === undefined || focus === i ? '' : 'sub' })))
}

export function createPhone({ complete, refresh }: { complete: (id: string) => void; refresh: () => void }) {
  $('refresh').addEventListener('click', refresh)
  $('app').hidden = false
  let shown = ''
  /** 완료를 한 번 눌러 둔 것. 빠르게 두 번 누른 것은 확인으로 치지 않는다 */
  let armed: { id: string; at: number } | undefined

  return {
    render(tasks: Task[] | null, view: GlassesView) {
      setText('now-status', view.status)
      setLines('now-body', view.body, view.focus)
      const now = Date.now()
      const rows = (tasks ?? []).map((t) => ({ id: t.id, title: t.title, meta: [dueText(t.due, now), t.list].filter(Boolean).join(' · ') }))
      const key = JSON.stringify(rows)
      if (key === shown) return
      shown = key
      $('list').replaceChildren(...rows.map(({ id, title, meta }) => {
        const asking = armed?.id === id
        const button = Object.assign(document.createElement('button'), { type: 'button', textContent: asking ? '한 번 더' : '완료' })
        button.addEventListener('click', () => {
          if (armed?.id !== id) {
            armed = { id, at: Date.now() }
            for (const other of $('list').querySelectorAll('button')) other.textContent = other === button ? '한 번 더' : '완료'
          } else if (Date.now() - armed.at >= CONFIRM_AFTER_MS) {
            armed = undefined
            complete(id)
          }
        })
        const li = document.createElement('li')
        const text = document.createElement('div')
        text.append(Object.assign(document.createElement('div'), { textContent: title }), Object.assign(document.createElement('div'), { textContent: meta, className: 'note' }))
        li.append(text, button)
        return li
      }))
    },
  }
}
