// 폰 화면. 듣기를 켜고 끄고, 강의마다 언제 빨랐는지 보여 준다.
import { type AppState, isFast, rateOf, type Session, usualOf } from './coach.ts'
import { type GlassesView, type Mode, paceOf, reportOf } from './view.ts'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const make = (tag: string, text = '', className = '') => Object.assign(document.createElement(tag), { textContent: text, className })
/** 한 줄씩 그린다. 밝게 볼 줄이 정해져 있으면 나머지는 흐리게 */
function setLines(id: string, body: string, focus?: number) {
  const el = $(id)
  const key = `${focus}\n${body}`
  if (el.dataset.key === key) return
  el.dataset.key = key
  el.replaceChildren(...body.split('\n').map((text, i) => make('div', text, focus === undefined || focus === i ? '' : 'sub')))
}
const dateOf = (at: number) => new Date(at).toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' })

function chart(s: Session, usual: number | null): HTMLElement {
  const box = make('div', '', 'chart')
  box.setAttribute('role', 'img')
  box.setAttribute('aria-label', '1분마다의 말 빠르기. 자세한 때는 아래 글에 있습니다.')
  for (const m of s.minutes) {
    const rate = rateOf(m)
    const ratio = rate && usual ? rate / usual : null
    const bar = make('i', '', isFast(m, usual) ? 'fast' : '')
    // 평소의 0.5~1.5배를 바닥에서 꼭대기까지로 그린다.
    bar.style.height = ratio === null ? '0' : `${Math.min(100, Math.max(4, (ratio - 0.5) * 100))}%`
    box.append(bar)
  }
  return box
}

function card(s: Session, usual: number | null): HTMLElement {
  const li = make('li')
  li.append(make('h3', dateOf(s.at)))
  if (usual !== null && s.minutes.some((m) => rateOf(m) !== null)) {
    const total = s.minutes.reduce<[number, number]>((a, m) => [a[0] + m[0], a[1] + m[1]], [0, 0])
    li.append(make('p', `전체로는 ${paceOf(total[0] / total[1] / usual)}`), chart(s, usual))
    li.append(make('p', `가로는 시간(전체 ${s.minutes.length}분), 가운데 선은 평소 빠르기, 흰 막대는 빨랐던 때입니다.`, 'note'))
  }
  for (const line of reportOf(s, usual)) li.append(make('p', line))
  return li
}

export function createPhone(on: { toggle: () => void; clear: () => void }) {
  let drawn = ''
  let sure = false
  $('toggle').onclick = on.toggle
  $('clear').onclick = () => {
    if (!sure) { sure = true; $('clear').textContent = '정말 지우려면 한 번 더 누르세요'; return }
    sure = false
    $('clear').textContent = '기록 모두 지우기'
    on.clear()
  }
  $('app').hidden = false
  return {
    saved(ok: boolean) { $('save-status').textContent = ok ? '' : '기록을 저장하지 못했습니다.' },
    render(state: AppState, mode: Mode, v: GlassesView) {
      const usual = usualOf(state.sessions)
      setLines('now', v.body.trim() || '비어 있음. 알릴 것이 있을 때만 나옵니다.', v.body.trim() ? v.focus : undefined)
      const label = mode === 'on' ? '듣기 멈추기' : mode === 'paused' ? '이어서 듣기' : '듣기 시작'
      if ($('toggle').textContent !== label) $('toggle').textContent = label
      // 듣는 동안에는 1분에 한 번쯤만 다시 그린다.
      const key = JSON.stringify([mode, state.sessions.length, state.sessions[0]?.minutes.length, state.sessions[0]?.alerts.length, usual === null])
      if (key === drawn) return
      drawn = key
      const list = state.sessions.filter((s) => s.minutes.some((m) => m[1] > 0))
      $('none').hidden = list.length > 0
      $('clear').hidden = !list.length || mode === 'on'
      $('learning').hidden = usual !== null || !list.length
      $('list').replaceChildren(...list.map((s) => card(s, usual)))
    },
  }
}
