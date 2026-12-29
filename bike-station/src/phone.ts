// 폰 화면. 가까운 대여소를 보고, 자주 쓰는 곳을 저장한다.
import { findStations } from './relay.ts'
import { addStation, allStations, type AppState, removeStation } from './saved.ts'
import type { Near, Station } from './bikes.ts'
import { type Board, bikesText, type GlassesView } from './view.ts'

type Host = {
  getState(): AppState
  commit(next: AppState): Promise<boolean>
  /** 이 대여소를 안경에 띄운다 */
  choose(id: string): void
}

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
const make = (tag: string, className: string, ...children: (Node | string)[]) => {
  const el = document.createElement(tag)
  el.className = className
  el.append(...children)
  return el
}
/** 1초마다 불리므로 보이는 것이 바뀔 때만 다시 그린다 */
function paint(id: string, key: unknown, nodes: () => Node[]) {
  const el = $(id)
  const json = JSON.stringify(key)
  if (el.dataset.key === json) return
  el.dataset.key = json
  el.replaceChildren(...nodes())
}
const row = (...children: HTMLElement[]) => make('li', 'item', ...children)
/** 눌러서 고르는 줄. 이름과 설명을 나눠 담는다 */
function pick(name: string, meta: string, label: string, onClick: () => void) {
  const b = button('', label, onClick, 'pick')
  b.append(make('div', '', name), ...(meta ? [make('div', 'sub num', meta)] : []))
  return b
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
    if (!q) return setText('search-status', '대여소 이름을 적어 주세요.')
    setText('search-status', '찾는 중입니다.')
    try {
      const found = await findStations(q)
      if (mine !== turn) return
      setText('search-status', found.length ? '누르면 내 대여소에 저장합니다.' : '그 이름의 대여소가 없습니다.')
      $('results').replaceChildren(...found.map((station) => row(pick(station.name, '', `${station.name} 저장`, () => {
        const saved = host.commit(addStation(host.getState(), station))
        $('results').replaceChildren()
        setText('search-status', '')
        query.value = ''
        // 실패하면 위의 안내가 대신 알린다.
        void saved.then((ok) => { if (ok) setText('search-status', `저장했습니다: ${station.name}`) })
      }))))
    } catch (error) {
      if (mine === turn) setText('search-status', `${(error as Error).message}.`)
    }
  }
  $('search-form').addEventListener('submit', (e) => { e.preventDefault(); void search() })
  $('app').hidden = false

  return {
    render(state: AppState, near: Near[], id: string | null, board: Board | null, view: GlassesView) {
      const shownStation = board ? allStations(state, near).find((s) => s.id === id) : undefined
      const count = shownStation && board!.counts.get(shownStation.id)
      const dist = near.find((n) => n.id === id)?.dist
      setText('as-of', board ? `${new Date(board!.at).toTimeString().slice(0, 5)} 기준` : '')
      setText('now-status', shownStation || view.status === '자전거 대여소' ? '' : view.status)
      $('now-status').hidden = !$('now-status').textContent
      paint('hero', shownStation && [shownStation.name, bikesText(count), dist], () => (!shownStation ? [] : [
        make('p', 'title', shownStation.name),
        typeof count === 'number'
          ? make('div', 'count-row', make('div', 'hero-num', `${count}`, make('small', '', '대')), make('div', 'sub', '남은 자전거'))
          : make('p', 'title', bikesText(count)),
        ...(dist === undefined ? [] : [make('p', 'sub num', `거리 ${dist}m`)]),
      ]))
      setLines('now-body', shownStation ? '' : view.body, view.focus)
      setText('now-hint', view.hintBright ? view.hint : '')
      const key = JSON.stringify([state, near, id, board && [...board.counts]])
      if (key === shown) return
      shown = key
      // 다시 그려도 누르던 자리를 잃지 않게 한다.
      const focused = (document.activeElement as HTMLElement | null)?.dataset.key
      const choose = (station: Station, dist?: number) => {
        const count = bikesText(board?.counts.get(station.id))
        const meta = [count, dist === undefined ? '' : `${dist}m`].filter(Boolean).join(' · ')
        const b = pick(station.name, meta, `${station.name} 안경에 띄우기`, () => host.choose(station.id))
        b.setAttribute('aria-pressed', String(station.id === id))
        // 화면을 읽어 주는 기능에도 자전거 수가 들리게 한다.
        b.ariaLabel = `${[station.name, meta].join(' · ')}, 안경에 띄우기`
        return b
      }
      const current = (station: Station, ...children: HTMLElement[]) => {
        const li = row(...children)
        if (station.id === id) li.setAttribute('aria-current', 'true')
        return li
      }
      $('near').hidden = !near.length
      $('near-list').replaceChildren(...near.map((n) => current(n, choose(n, n.dist))))
      $('no-saved').hidden = state.saved.length > 0
      $('saved').replaceChildren(...state.saved.map((station) =>
        current(station, choose(station), button('삭제', `${station.name} 삭제`, () => host.commit(removeStation(host.getState(), station.id)), 'btn btn-text'))))
      if (focused) document.querySelector<HTMLElement>(`[data-key="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true })
    },
    saved(ok: boolean) {
      setText('save-status', ok ? '' : '폰에 저장하지 못했습니다. 앱을 닫으면 방금 바꾼 것이 사라질 수 있습니다.')
    },
  }
}
