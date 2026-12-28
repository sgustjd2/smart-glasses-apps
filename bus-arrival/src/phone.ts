// 폰 화면. 정류장을 찾아 저장하고, 안경에 볼 버스를 고른다.
import type { Bus, NearStation, Station } from './bus.ts'
import { findStations, getArrivals } from './relay.ts'
import { type AppState, deleteStop, moveStop, type Route, saveStop, type Stop } from './stops.ts'
import type { GlassesView } from './view.ts'

type Host = {
  getState(): AppState
  commit(next: AppState): Promise<boolean>
  /** 이 정류장을 안경에 띄운다 */
  choose(id: number): void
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
function el<K extends keyof HTMLElementTagNameMap>(tag: K, text: string, className = '') {
  const e = document.createElement(tag)
  e.textContent = text
  if (className) e.className = className
  return e
}
function button(text: string, label: string, key: string, onClick: () => void) {
  const b = el('button', text)
  b.type = 'button'
  b.ariaLabel = label
  b.dataset.key = key
  b.addEventListener('click', onClick)
  return b
}

export function createPhone(host: Host) {
  const queryInput = $<HTMLInputElement>('query')
  const nameInput = $<HTMLInputElement>('name')
  const saveButton = $<HTMLButtonElement>('save')
  let shown = ''
  let onGlasses: number | null = null
  let near: NearStation[] = []
  /** 한 번 더 누르면 지울 정류장 */
  let armed: number | null = null
  /** 고치거나 새로 넣는 중인 정류장. id가 null이면 새로 넣는다 */
  let editing: { id: number | null; station: Station; picked: Map<string, Route> } | null = null
  /** 늦게 온 답이 다른 화면을 바꾸지 않게 한다 */
  let turn = 0

  function open(id: 'home' | 'search' | 'editor') {
    turn++
    for (const x of ['home', 'search', 'editor']) $(x).hidden = x !== id
    scrollTo(0, 0)
  }

  // 정류장 찾기
  async function search() {
    const q = queryInput.value.trim()
    $('stations').replaceChildren()
    if (q.length < 2) return setText('search-status', '두 글자 이상 적어 주세요.')
    const mine = ++turn
    setText('search-status', '찾는 중입니다.')
    try {
      const stations = await findStations(q)
      if (mine !== turn) return
      setText('search-status', stations.length ? `${stations.length}곳을 찾았습니다. 정류장 표지판의 번호와 같은 곳을 고르세요.` : '찾지 못했습니다. 서울 정류장 이름의 일부만 적어 보세요.')
      $('stations').replaceChildren(...stations.map((s) => {
        const item = el('li', '')
        const pick = button(`${s.name} (${numberText(s.ars)})`, `${s.name} ${s.ars} 고르기`, s.ars, () => openEditor(null, s, []))
        pick.className = 'choose'
        item.append(pick)
        return item
      }))
    } catch (error) {
      if (mine === turn) setText('search-status', `${(error as Error).message}.`)
    }
  }
  const numberText = (ars: string) => `${ars.slice(0, 2)}-${ars.slice(2)}`

  // 볼 버스 고르기
  function openEditor(id: number | null, station: Station, routes: Route[], name = '') {
    editing = { id, station, picked: new Map(routes.map((r) => [r.id, r])) }
    nameInput.value = name
    nameInput.placeholder = station.name
    setText('editor-title', id === null ? '정류장 추가' : '정류장 고치기')
    setText('editor-station', `${station.name} (${numberText(station.ars)})`)
    setText('editor-next', '')
    setText('editor-error', '')
    $('buses').replaceChildren()
    open('editor')
    check()
    void loadBuses(station.ars)
  }
  async function loadBuses(ars: string) {
    const mine = turn
    $('retry').hidden = true
    setText('editor-status', '버스를 받는 중입니다.')
    try {
      const { buses, next } = await getArrivals(ars)
      if (mine !== turn || !editing) return
      setText('editor-next', next.length ? `다음 정류장: ${next.slice(0, 3).join(', ')}` : '')
      setText('editor-status', buses.length ? '' : '이 정류장에 서는 버스를 받지 못했습니다.')
      $('retry').hidden = buses.length > 0
      drawBuses(buses)
    } catch (error) {
      if (mine !== turn) return
      setText('editor-status', `${(error as Error).message}.`)
      $('retry').hidden = false
    }
  }
  function drawBuses(buses: Bus[]) {
    const { picked } = editing!
    // 전에 고른 버스가 지금 목록에 없어도 지우지 않고 보여 준다.
    const gone = [...picked.values()].filter((r) => !buses.some((b) => b.id === r.id))
    const rows = [...buses.map((b) => ({ id: b.id, name: b.name, note: b.toward && `${b.toward} 방면` })), ...gone.map((r) => ({ ...r, note: '지금 목록에 없음' }))]
    $('buses').replaceChildren(...rows.map(({ id, name, note }) => {
      const box = el('input', '')
      box.type = 'checkbox'
      box.checked = picked.has(id)
      box.addEventListener('change', () => { if (box.checked) picked.set(id, { id, name }); else picked.delete(id); check() })
      const label = el('label', '')
      const words = el('span', name)
      if (note) words.append(' ', el('span', note, 'note'))
      label.append(box, words)
      const item = el('li', '')
      item.append(label)
      return item
    }))
  }
  function check() {
    saveButton.disabled = !editing?.picked.size
    setText('picked', editing?.picked.size ? `${editing.picked.size}대를 골랐습니다.` : '안경에 볼 버스를 고르세요.')
  }

  function drawStops({ stops }: AppState) {
    $('no-stop').hidden = stops.length > 0
    $('stops').replaceChildren(...stops.map((stop: Stop, i) => {
      const { id, name, station, ars, routes } = stop
      const choose = button(name, `${name} 안경에 띄우기`, `choose${id}`, () => host.choose(id))
      choose.className = 'choose'
      choose.setAttribute('aria-pressed', String(id === onGlasses))
      const up = button('위로', `${name} 위로`, `up${id}`, () => void host.commit(moveStop(host.getState(), id, -1)))
      const down = button('아래로', `${name} 아래로`, `down${id}`, () => void host.commit(moveStop(host.getState(), id, 1)))
      up.disabled = i === 0
      down.disabled = i === stops.length - 1
      const remove = button(armed === id ? '한 번 더 누르면 삭제' : '삭제', `${name} 삭제`, `remove${id}`, () => {
        if (armed !== id) return arm(id)
        armed = null
        void host.commit(deleteStop(host.getState(), id))
      })
      remove.dataset.armed = ''
      const tools = el('div', '', 'tools')
      tools.append(button('고치기', `${name} 고치기`, `edit${id}`, () => openEditor(id, { ars, name: station }, routes, name === station ? '' : name)), up, down, remove)
      const item = el('li', '')
      item.append(choose, el('p', `${station} (${numberText(ars)}) · ${routes.map((r) => r.name).join(', ')}`, 'note'), tools)
      return item
    }))
  }
  function drawNear(stations: NearStation[]) {
    const { stops } = host.getState()
    const rest = stations.filter((n) => !stops.some((x) => x.ars === n.ars))
    $('near').hidden = !rest.length
    $('near-stops').replaceChildren(...rest.map((n) => {
      const pick = button(`${n.name} (${numberText(n.ars)}) · ${n.dist}m`, `${n.name} ${n.ars} 저장하기`, `near${n.ars}`, () => openEditor(null, n, []))
      pick.className = 'choose'
      const item = el('li', '')
      item.append(pick)
      return item
    }))
  }
  function drawList() {
    const key = JSON.stringify([host.getState(), near, onGlasses, armed])
    if (key === shown) return
    shown = key
    // 다시 그려도 누르던 자리를 잃지 않게 한다.
    const focused = (document.activeElement as HTMLElement | null)?.dataset.key
    drawStops(host.getState())
    drawNear(near)
    if (focused) document.querySelector<HTMLElement>(`#home [data-key="${focused}"]`)?.focus({ preventScroll: true })
  }
  function arm(id: number | null) {
    armed = id
    drawList()
  }

  $('add').addEventListener('click', () => { setText('search-status', ''); $('stations').replaceChildren(); queryInput.value = ''; open('search'); queryInput.focus() })
  $('search-form').addEventListener('submit', (e) => { e.preventDefault(); void search() })
  $('search-cancel').addEventListener('click', () => open('home'))
  $('retry').addEventListener('click', () => { if (editing) void loadBuses(editing.station.ars) })
  $('cancel').addEventListener('click', () => { editing = null; open('home') })
  saveButton.addEventListener('click', async () => {
    if (!editing) return
    const target = editing
    saveButton.disabled = true
    const { station, picked } = target
    const { state, id } = saveStop(host.getState(), target.id, { ars: station.ars, station: station.name, name: nameInput.value.trim() || station.name, routes: [...picked.values()] })
    // 저장에 실패해 다시 눌러도 같은 정류장을 덮어쓴다.
    target.id = id
    const ok = await host.commit(state)
    saveButton.disabled = false
    if (ok) { editing = null; open('home') } else setText('editor-error', '폰에 저장하지 못했습니다. 다시 눌러 주세요.')
  })
  // 다른 곳을 누르면 삭제를 취소한다. pointerdown에서 다시 그리면 누르던 버튼이 사라져 click이 오지 않는다.
  document.addEventListener('click', (e) => {
    if (armed !== null && (e.target as HTMLElement).dataset.armed === undefined) arm(null)
  })
  $('app').hidden = false

  return {
    render(s: AppState, stations: NearStation[], stop: number | null, view: GlassesView) {
      onGlasses = stop
      near = stations
      $('now').hidden = !s.stops.length && stop === null
      setText('now-status', view.status)
      setLines('now-body', view.body, view.focus)
      setText('now-hint', view.hint.trim())
      drawList()
    },
    saved(ok: boolean) {
      setText('save-status', ok ? '' : '폰에 저장하지 못했습니다. 앱을 닫으면 방금 바꾼 것이 사라질 수 있습니다.')
    },
  }
}
