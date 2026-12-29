// 폰 화면. 운동을 고르고, 안경과 같은 내용을 보며 조작한다.
import { type Action, phase, PRESETS, type State } from './timer.ts'
import { type GlassesView, planText } from './view.ts'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const setText = (id: string, text: string) => { if ($(id).textContent !== text) $(id).textContent = text }
const make = (tag: string, className: string, ...children: (Node | string)[]) => {
  const el = document.createElement(tag)
  el.className = className
  el.append(...children)
  return el
}
/** 안경에 나온 줄을 그린다. 남은 시간(모두 걸리는 시간)은 크게, 글자 막대는 막대 그림으로 */
function setBody(body: string, idle: boolean) {
  const el = $('now-body')
  const key = `${idle}\n${body}`
  if (el.dataset.key === key) return
  el.dataset.key = key
  el.replaceChildren(...body.split('\n').flatMap((line, i) => {
    if (/^[━─]+$/.test(line)) return [Object.assign(document.createElement('progress'), { max: line.length, value: line.split('━').length - 1, ariaLabel: '남은 시간' })]
    // 시간만 적힌 줄이다. '운동 20초 · 휴식 10초' 같은 계획 줄은 여기에 들지 않는다.
    // 시작 전 첫 줄은 운동 이름이다. '휴식 60초' 같은 이름을 시간으로 읽지 않는다.
    const time = !(idle && i === 0) && line.match(/^(준비|운동|휴식|모두) ((?:\d+분)?(?: ?\d+초)?)$/)
    if (!time) return [make('div', i ? 'sub' : 'title', line)]
    const parts = [...time[2].matchAll(/(\d+)(분|초)/g)].flatMap((m) => [m[1], make('small', '', m[2])])
    return [make('div', 'sub', time[1]), make('div', 'hero-num', ...parts)]
  }))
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
      setBody(view.body, current === 'idle')
      if (document.activeElement !== select) select.value = String(state.preset)
      select.disabled = current === 'running' || current === 'paused'
      setText('toggle', { idle: '시작', running: '일시정지', paused: '계속', finished: '처음으로' }[current])
      $('stop').hidden = current !== 'running' && current !== 'paused'
    },
  }
}
