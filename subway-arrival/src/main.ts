import { AppLocationAccuracy, waitForEvenAppBridge } from '@evenrealities/even_hub_sdk'
import { createGlasses } from './glasses.ts'
import { actionOf, createInputFilter } from './input.ts'
import { createPhone } from './phone.ts'
import { isPaused, shouldAsk } from './polling.ts'
import { findNear, getArrivals } from './relay.ts'
import { allStations, type AppState, parseState, pickNear } from './saved.ts'
import type { Near } from './subway.ts'
import { inTurn } from './turn.ts'
import { type Board, glassesView, linesOf, move } from './view.ts'

const STORAGE_KEY = 'subwayArrival.v1'
const LOCATE_MS = 8000
/** 위치를 다시 묻기까지 */
const LOCATE_GAP_MS = 60_000

async function start() {
  const bridge = inTurn(await waitForEvenAppBridge())
  // 읽기에 실패하면 여기서 멈춘다. 빈 상태로 열면 저장된 역을 덮어쓸 수 있다.
  let state = parseState((await bridge.getLocalStorage(STORAGE_KEY)) ?? '')
  let station: string | null = state.saved[0] ?? null
  /** ''이면 첫 노선, null이면 마지막 노선(받은 뒤에 정해진다) */
  let line: string | null = ''
  /** 역마다 받은 정보, 받지 못한 까닭, 마지막으로 요청한 때 */
  const boards = new Map<string, Board>()
  const errors = new Map<string, string>()
  const asked = new Map<string, number>()
  let touchedAt = Date.now()
  /** 사람이 역을 고른 때. 화면이 다시 켜진 것은 세지 않는다 */
  let pickedAt = -Infinity
  /** 가까운 역. 저장하지 않는다 */
  let near: Near[] = []
  let locatedAt = -Infinity
  let locating = false
  let writes: Promise<unknown> = Promise.resolve()
  let glasses: Awaited<ReturnType<typeof createGlasses>> | undefined

  const stations = () => allStations(state, near)
  const lineNow = (lines: string[]) => (line === null ? lines.at(-1) ?? '' : line || (lines[0] ?? ''))
  function view() {
    const now = Date.now()
    const board = (station && boards.get(station)) || null
    return glassesView({
      stations: stations(), station, line: lineNow(linesOf(board)), board, now, error: (station && errors.get(station)) || '',
      paused: isPaused(now, touchedAt),
      // 위치가 끝내 오지 않아도 안내가 멈춰 있지 않게 한다.
      locating: locating && now - locatedAt < LOCATE_MS + 4000,
    })
  }

  /** 가까운 역을 찾는다. follow면 보던 역도 바꾼다. 그사이 사람이 조작했으면 그대로 둔다 */
  async function locate(follow: boolean) {
    const from = Date.now()
    if (from - locatedAt < LOCATE_GAP_MS) return
    locatedAt = from
    locating = true
    try {
      const at = await bridge.getAppLocation({ accuracy: AppLocationAccuracy.High, timeoutMs: LOCATE_MS })
      const found = at ? await findNear(at.latitude, at.longitude) : []
      if (locatedAt !== from) return
      near = found
      if ((follow && pickedAt <= from) || !station || !stations().includes(station)) {
        const next = pickNear(state, near) ?? station ?? state.saved[0] ?? null
        if (next !== station) { station = next; line = '' }
      }
    } catch { /* 위치를 모르거나 수도권 밖이면 저장한 역만 쓴다 */ }
    if (locatedAt === from) locating = false
    render()
  }

  async function ask(name: string) {
    const from = Date.now()
    asked.set(name, from)
    try {
      const { trains, age } = await getArrivals(name)
      // 먼저 보낸 요청이 늦게 오면 새 정보를 덮어쓰지 않는다.
      if (asked.get(name) !== from) return
      boards.set(name, { at: Date.now() - age, trains })
      errors.delete(name)
    } catch (error) {
      if (asked.get(name) === from) errors.set(name, (error as Error).message)
    }
    render()
  }
  function render(tapped = false) {
    // 폰 화면이 꺼져도 안경은 보고 있을 수 있어, 가려져 있어도 받는다. 하루 요청 한도는 조작이 없으면 멈춰서 아낀다.
    if (station && shouldAsk(Date.now(), asked.get(station), touchedAt, tapped)) void ask(station)
    const now = view()
    glasses?.show(now)
    const board = (station && boards.get(station)) || null
    phone.render(state, near, station, now, board, lineNow(linesOf(board)))
  }

  function commit(next: AppState): Promise<boolean> {
    state = next
    if (!station || !stations().includes(station)) { station = stations()[0] ?? null; line = '' }
    touchedAt = pickedAt = Date.now()
    const json = JSON.stringify(next)
    const saved = writes.then(() => bridge.setLocalStorage(STORAGE_KEY, json)).then((ok) => ok !== false, () => false)
    writes = saved
    void saved.then((ok) => phone.saved(ok))
    render()
    return saved
  }

  const phone = createPhone({
    commit,
    getState: () => state,
    choose(name) { station = name; line = ''; touchedAt = pickedAt = Date.now(); render(true) },
  })
  const accept = createInputFilter()
  bridge.onEvenHubEvent((event) => {
    const now = Date.now()
    const action = actionOf(event)
    if (!action || !accept(action, now)) return
    touchedAt = now
    if (action === 'next' || action === 'prev') {
      pickedAt = now
      const lines = linesOf((station && boards.get(station)) || null)
      ;({ station, line } = move(stations(), station, lineNow(lines), lines, action === 'next' ? 1 : -1))
    }
    if (action === 'exit') void writes.then(() => bridge.shutDownPageContainer(1))
    if (action === 'refresh') glasses?.invalidate()
    if (action === 'tap') void locate(false)
    if (action === 'refresh') void locate(true)
    render(action === 'tap' || action === 'refresh')
  })

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) void locate(true)
    render(!document.hidden)
  })
  // SDK 0.0.16은 전역 타이머를 바꾸므로 하나만 켜고 취소하지 않는다.
  setInterval(() => render(), 1000)
  void locate(true)
  render()

  try {
    glasses = await createGlasses(bridge, view())
    render()
  } catch (error) {
    console.error('안경 화면을 만들지 못함', error)
  }
}

start().catch((error) => {
  console.error(error)
  document.getElementById('loading')!.textContent = '앱을 열지 못했습니다. Even 앱에서 다시 열어 주세요.'
})
