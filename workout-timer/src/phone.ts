// 폰 화면. 운동을 고르고, 안경과 같은 내용을 보며 조작한다.
import { type Action, phase, PRESETS, type State } from './timer.ts'
import { type GlassesView, planText } from './view.ts'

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

export function createPhone({ press, choose, stop }: { press: (action: Action) => void; choose: (preset: number) => void; stop: () => void }) {
  const select = $<HTMLSelectElement>('preset')
  select.append(...PRESETS.map((p, i) => new Option(`${p.name} (${planText(i)})`, String(i))))
  // 고른 뒤에는 초점을 푼다. 초점이 남으면 안경에서 바꾼 것이 목록에 안 보인다.
  select.addEventListener('change', () => { select.blur(); choose(Number(select.value)) })
  $('toggle').addEventListener('click', () => press('tap'))
  $('stop').addEventListener('click', stop)
  $('app').hidden = false

  return {
    render(state: State, now: number, view: GlassesView) {
      const current = phase(state, now)
      setText('now-status', view.status)
      setLines('now-body', view.body, view.focus)
      if (document.activeElement !== select) select.value = String(state.preset)
      select.disabled = current === 'running' || current === 'paused'
      setText('toggle', { idle: '시작', running: '일시정지', paused: '계속', finished: '처음으로' }[current])
      $('stop').hidden = current !== 'running' && current !== 'paused'
    },
  }
}
