// 폰 화면. 작업을 모두 본다. 보내거나 바꾸는 것은 없다.
import { ago, LABEL } from './jobs.ts'
import { type Board, type GlassesView, indexOf } from './view.ts'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const setText = (id: string, text: string) => { if ($(id).textContent !== text) $(id).textContent = text }
/** 본문을 한 줄씩 그린다. 밝게 볼 줄이 정해져 있으면 나머지는 흐리게 */
function setLines(id: string, body: string, focus?: number) {
  const el = $(id)
  const key = `${focus}\n${body}`
  if (el.dataset.key === key) return
  el.dataset.key = key
  el.replaceChildren(...(body ? body.split('\n') : []).map((text, i) => Object.assign(document.createElement('div'), { textContent: text, className: focus === undefined || focus === i ? '' : 'sub' })))
}

export function createPhone(refresh: () => void) {
  $('refresh').addEventListener('click', refresh)
  $('app').hidden = false
  let shown = ''

  return {
    render(board: Board, view: GlassesView) {
      const { jobs } = board
      const at = new Date(board.at)
      setText('as-of', board.at ? `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')} 기준` : '')
      // 핵심 판: 답이 필요한 작업 수. 받기 전, 작업이 없을 때, 안경에서 자세히 볼 때는 안경과 같은 글을 함께 보인다.
      $('count').hidden = !jobs
      setText('count-num', `${jobs?.filter((j) => j.state === 'waiting').length ?? 0}`)
      setText('count-all', `작업 ${jobs?.length ?? 0}개`)
      setText('now-status', view.hint.trim())
      setLines('now-body', !jobs?.length || board.detail ? view.body : '')
      $('list-title').hidden = !jobs?.length
      const now = Date.now()
      const rows = (jobs ?? []).map((j) => [j.name, [LABEL[j.state], j.folder, ago(j.since, now)].filter(Boolean).join(' · '), j.state])
      const key = JSON.stringify(rows)
      if (key !== shown) {
        shown = key
        $('list').replaceChildren(...rows.map(([name, meta, state]) => {
          const li = document.createElement('li')
          li.className = 'item'
          const main = Object.assign(document.createElement('div'), { className: 'item-main' })
          main.append(Object.assign(document.createElement('div'), { textContent: name }), Object.assign(document.createElement('div'), { textContent: meta, className: state === 'waiting' ? 'sub warning' : 'sub' }))
          li.append(main)
          return li
        }))
      }
      // 안경에서 고른 작업. 다시 그리지 않고 표시만 바꾼다.
      const chosen = jobs?.length ? indexOf(board) : -1
      Array.from($('list').children).forEach((li, i) => {
        if (i === chosen) li.setAttribute('aria-current', 'true')
        else li.removeAttribute('aria-current')
      })
    },
  }
}
