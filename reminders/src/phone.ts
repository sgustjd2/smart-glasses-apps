// 폰 화면. 남은 할 일을 모두 보고 완료한다.
import { dueText } from './tasks.ts'
import type { GlassesView, State } from './view.ts'
import { ADD_ID, type Voice } from './voice.ts'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const CONFIRM_AFTER_MS = 600
const setText = (id: string, text: string) => { if ($(id).textContent !== text) $(id).textContent = text }
/** 본문을 한 줄씩 그린다. 밝게 볼 줄이 정해져 있으면 나머지는 흐리게 */
function setLines(id: string, body: string, focus?: number) {
  const el = $(id)
  const key = `${focus}\n${body}`
  if (el.dataset.key === key) return
  el.dataset.key = key
  // '> '는 안경에서 고른 줄 표시라 폰에는 옮기지 않는다.
  el.replaceChildren(...(body ? body.split('\n') : []).map((text, i) => Object.assign(document.createElement('div'), { textContent: text.replace(/^\s*> /, '').trimStart(), className: focus === undefined || focus === i ? '' : 'sub' })))
}

export function createPhone({ complete, refresh }: { complete: (id: string) => void; refresh: () => void }) {
  $('refresh').addEventListener('click', refresh)
  $('app').hidden = false
  let shown = ''
  /** 완료를 한 번 눌러 둔 것. 빠르게 두 번 누른 것은 확인으로 치지 않는다 */
  let armed: { id: string; at: number } | undefined

  const make = (tag: string, className: string, ...children: (Node | string)[]) => {
    const el = document.createElement(tag)
    el.className = className
    el.append(...children)
    return el
  }
  const label = (button: Element, asking: boolean) => {
    button.textContent = asking ? '한 번 더' : '완료'
    button.className = asking ? 'btn btn-primary' : 'btn'
  }

  return {
    /** at은 목록을 마지막으로 받은 때 */
    render(state: State, view: GlassesView, voice: Voice, at: number | undefined) {
      const { tasks } = state
      const now = Date.now()
      const rows = (tasks ?? []).map((t) => ({ id: t.id, title: t.title, list: t.list, meta: dueText(t.due, now) }))
      const time = at === undefined ? '' : new Date(at)
      setText('as-of', time ? `${String(time.getHours()).padStart(2, '0')}:${String(time.getMinutes()).padStart(2, '0')} 기준` : '')
      // 핵심 판: 남은 수를 크게. 묻기·말로 적기·받는 중처럼 안경에 안내가 뜨면 같은 글을 함께 보인다.
      const late = rows.filter((r) => r.meta === '지남').length
      $('count').hidden = !tasks
      setText('count-num', `${rows.length}`)
      setText('count-late', late ? `지난 일 ${late}개` : '')
      const message = !!voice || !tasks?.length || state.confirming || state.id === ADD_ID
      setText('now-status', view.status)
      $('now-status').hidden = view.status === '미리 알림'
      // '+ 말로 적기'만 골랐을 때는 아래 목록과 겹치지 않게 그 줄만 보인다.
      const adding = !voice && !!tasks?.length && state.id === ADD_ID
      setLines('now-body', adding ? view.body.split('\n')[view.focus ?? 0] : message ? view.body : '', adding ? undefined : view.focus)
      setText('now-error', tasks ? state.error : '')

      const key = JSON.stringify(rows)
      if (key !== shown) {
        shown = key
        // 맥의 목록마다 한 판. 기한이 빠른 일이 있는 목록이 위에 온다.
        const groups = [...new Set(rows.map((r) => r.list))]
        $('list').replaceChildren(...groups.flatMap((name) => [
          make('h2', 'section-title', name || '남은 할 일'),
          make('ul', 'panel list', ...rows.filter((r) => r.list === name).map(({ id, title, meta }) => {
            const button = make('button', 'btn') as HTMLButtonElement
            button.type = 'button'
            label(button, armed?.id === id)
            button.addEventListener('click', () => {
              if (armed?.id !== id) {
                armed = { id, at: Date.now() }
                for (const other of $('list').querySelectorAll('button')) label(other, other === button)
              } else if (Date.now() - armed.at >= CONFIRM_AFTER_MS) {
                armed = undefined
                complete(id)
              }
            })
            const li = make('li', 'item', make('div', 'item-main', make('div', '', title), ...(meta ? [make('div', meta === '지남' ? 'sub danger' : 'sub', meta)] : [])), button)
            li.dataset.id = id
            return li
          })),
        ]))
      }
      // 안경에서 고른 것. 버튼의 포커스를 잃지 않게 다시 그리지 않고 표시만 바꾼다.
      for (const li of $('list').querySelectorAll<HTMLElement>('li')) {
        if (li.dataset.id === state.id) li.setAttribute('aria-current', 'true')
        else li.removeAttribute('aria-current')
      }
    },
  }
}
