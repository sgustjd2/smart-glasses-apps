// 폰 화면. 가까운 역을 보고, 자주 타는 역을 저장한다.
import { findStations } from './relay.ts'
import { addStation, type AppState, removeStation } from './saved.ts'
import type { Near } from './subway.ts'
import { type Board, clock, destOf, directions, type GlassesView, titleOf, whenOf } from './view.ts'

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
  el.replaceChildren(...(body ? body.split('\n') : []).map((text, i) => Object.assign(document.createElement('div'), { textContent: text, className: focus === undefined || focus === i ? '' : 'sub' })))
}
const make = (tag: string, className: string, ...children: (Node | string)[]) => {
  const el = document.createElement(tag)
  el.className = className
  el.append(...children)
  return el
}
/** 방향마다 한 줄. 안경처럼 먼저 오는 열차의 남은 시간을 크게, 그다음 열차는 아래에 작게 */
function setArrivals(dirs: ReturnType<typeof directions>) {
  const rows = dirs.map(({ dir, toward, shown: [first, next] }) => ({
    toward: toward || dir,
    dest: destOf(first),
    badges: [first.express ? '급행' : '', first.last ? '막차' : ''].filter(Boolean),
    more: [first.stops > 0 && first.sec !== null ? `${first.stops}정거장 전` : '', next ? [next.sec === null ? '다음 열차' : '다음', whenOf(next), next.dest, next.express ? '급행' : '', next.last ? '막차' : ''].filter(Boolean).join(' ') : ''].filter(Boolean).join(' · '),
    minutes: first.sec !== null && first.sec >= 60 ? `${Math.floor(first.sec / 60)}` : '',
    // 남은 시간을 모르면 서울시가 알려 준 글을 그대로 둔다.
    words: first.sec === null ? first.note : first.sec < 60 ? '곧 도착' : '',
  }))
  const list = $('now-arrivals')
  const key = JSON.stringify(rows)
  list.hidden = !rows.length
  if (list.dataset.key === key) return
  list.dataset.key = key
  list.replaceChildren(...rows.map((r) => make('li', '',
    make('div', 'item-main',
      make('div', 'sub', r.toward),
      make('div', 'title', r.dest, ...r.badges.map((b) => make('span', 'badge', b))),
      make('div', 'sub num', r.more)),
    r.minutes ? make('div', 'hero-num', r.minutes, make('small', '', '분')) : make('div', 'title', r.words))))
}
function button(text: string, label: string, onClick: () => void, className = 'btn') {
  const b = document.createElement('button')
  b.type = 'button'
  b.textContent = text
  b.ariaLabel = label
  b.dataset.key = label
  b.className = className
  b.addEventListener('click', onClick)
  return b
}
const item = (className: string, ...children: HTMLElement[]) => make('li', className, ...children)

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
      $('results').replaceChildren(...names.map((name) => item('', button(titleOf(name), `${titleOf(name)} 저장`, () => {
        const saved = host.commit(addStation(host.getState(), name))
        $('results').replaceChildren()
        setText('search-status', '')
        query.value = ''
        // 실패하면 위의 안내가 대신 알린다.
        void saved.then((ok) => { if (ok) setText('search-status', `${titleOf(name)}을 저장했습니다.`) })
      }, 'btn chip'))))
    } catch (error) {
      if (mine === turn) setText('search-status', `${(error as Error).message}.`)
    }
  }
  $('search-form').addEventListener('submit', (e) => { e.preventDefault(); void search() })
  $('app').hidden = false

  return {
    render(state: AppState, near: Near[], station: string | null, view: GlassesView, board: Board | null, line: string) {
      // 화면에 열차가 없으면 안경과 같은 안내 글을 보여 준다.
      const dirs = board && station ? directions(board, line, Date.now()) : []
      setText('now-status', board ? `${clock(board.at)} 기준` : '')
      $('line-title').hidden = !board || !line
      setText('line-title', line)
      setArrivals(dirs)
      setLines('now-body', dirs.length ? '' : view.body, view.focus)
      setText('now-hint', view.hintBright ? view.hint : '')
      const key = JSON.stringify([state, near, station])
      if (key === shown) return
      shown = key
      // 다시 그려도 누르던 자리를 잃지 않게 한다.
      const focused = (document.activeElement as HTMLElement | null)?.dataset.key
      const choose = (name: string, text: string, from: string) => {
        const b = button(text, `${titleOf(name)} 안경에 띄우기`, () => host.choose(name), 'btn chip')
        b.dataset.key = `${from} ${name}`
        b.setAttribute('aria-pressed', String(name === station))
        return item('', b)
      }
      // 안경의 역 차례와 같게: 저장한 역, 그 뒤에 저장하지 않은 가까운 역. 같은 역을 두 번 그리지 않는다.
      const withDist = (name: string) => [titleOf(name), ...near.filter((n) => n.name === name).map((n) => `${n.dist}m`)].join(' · ')
      const others = near.filter((n) => !state.saved.includes(n.name))
      $('near').hidden = !others.length
      $('near-stations').replaceChildren(...others.map((n) => choose(n.name, withDist(n.name), 'near')))
      $('saved-chips').replaceChildren(...state.saved.map((name) => choose(name, withDist(name), 'saved')))
      $('no-saved').hidden = state.saved.length > 0
      $('saved').hidden = !state.saved.length
      $('saved').replaceChildren(...state.saved.map((name) => item('item',
        make('span', 'item-main', titleOf(name)),
        button('삭제', `${titleOf(name)} 삭제`, () => host.commit(removeStation(host.getState(), name)), 'btn btn-text'))))
      if (focused) document.querySelector<HTMLElement>(`[data-key="${focused}"]`)?.focus({ preventScroll: true })
    },
    saved(ok: boolean) {
      setText('save-status', ok ? '' : '폰에 저장하지 못했습니다. 앱을 닫으면 방금 바꾼 것이 사라질 수 있습니다.')
    },
  }
}
