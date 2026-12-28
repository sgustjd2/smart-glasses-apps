// 폰 화면. 가까운 역을 보고, 자주 타는 역을 저장한다.
import { findStations } from './relay.ts'
import { addStation, type AppState, removeStation } from './saved.ts'
import type { Near } from './subway.ts'
import { type GlassesView, titleOf } from './view.ts'

type Host = {
  getState(): AppState
  commit(next: AppState): Promise<boolean>
  /** 이 역을 안경에 띄운다 */
  choose(station: string): void
}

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
function button(text: string, label: string, onClick: () => void, className = '') {
  const b = document.createElement('button')
  b.type = 'button'
  b.textContent = text
  b.ariaLabel = label
  b.dataset.key = label
  b.className = className
  b.addEventListener('click', onClick)
  return b
}
const row = (...children: HTMLElement[]) => {
  const item = document.createElement('li')
  item.className = 'row'
  item.append(...children)
  return item
}

export function createPhone(host: Host) {
  const query = $<HTMLInputElement>('query')
  let shown = ''
  /** 늦게 온 검색 결과가 새 검색을 덮어쓰지 않게 한다 */
  let turn = 0

  async function search() {
    const q = query.value.trim()
    const mine = ++turn
    $('results').replaceChildren()
    if (!q) return setText('search-status', '역 이름을 적어 주세요.')
    setText('search-status', '찾는 중입니다.')
    try {
      const names = await findStations(q)
      if (mine !== turn) return
      setText('search-status', '누르면 내 역에 저장합니다.')
      $('results').replaceChildren(...names.map((name) => row(button(titleOf(name), `${titleOf(name)} 저장`, () => {
        const saved = host.commit(addStation(host.getState(), name))
        $('results').replaceChildren()
        setText('search-status', '')
        query.value = ''
        // 실패하면 위의 안내가 대신 알린다.
        void saved.then((ok) => { if (ok) setText('search-status', `${titleOf(name)}을 저장했습니다.`) })
      }, 'choose'))))
    } catch (error) {
      if (mine === turn) setText('search-status', `${(error as Error).message}.`)
    }
  }
  $('search-form').addEventListener('submit', (e) => { e.preventDefault(); void search() })
  $('app').hidden = false

  return {
    render(state: AppState, near: Near[], station: string | null, view: GlassesView) {
      setText('now-status', view.status)
      setLines('now-body', view.body, view.focus)
      setText('now-hint', view.hintBright ? view.hint : '')
      const key = JSON.stringify([state, near, station])
      if (key === shown) return
      shown = key
      // 다시 그려도 누르던 자리를 잃지 않게 한다.
      const focused = (document.activeElement as HTMLElement | null)?.dataset.key
      const choose = (name: string, text: string) => {
        const b = button(text, `${titleOf(name)} 안경에 띄우기`, () => host.choose(name), 'choose')
        b.setAttribute('aria-pressed', String(name === station))
        return b
      }
      $('near').hidden = !near.length
      $('near-stations').replaceChildren(...near.map((n) => row(choose(n.name, `${titleOf(n.name)} · ${n.dist}m`))))
      $('no-saved').hidden = state.saved.length > 0
      $('saved').replaceChildren(...state.saved.map((name) =>
        row(choose(name, titleOf(name)), button('삭제', `${titleOf(name)} 삭제`, () => host.commit(removeStation(host.getState(), name))))))
      if (focused) document.querySelector<HTMLElement>(`[data-key="${focused}"]`)?.focus({ preventScroll: true })
    },
    saved(ok: boolean) {
      setText('save-status', ok ? '' : '폰에 저장하지 못했습니다. 앱을 닫으면 방금 바꾼 것이 사라질 수 있습니다.')
    },
  }
}
