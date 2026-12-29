import { AppLocationAccuracy, waitForEvenAppBridge } from '@evenrealities/even_hub_sdk'
import { createGlasses } from './glasses.ts'
import { actionOf, createInputFilter } from './input.ts'
import { createPhone } from './phone.ts'
import { isPaused, shouldAsk } from './polling.ts'
import type { NearStation } from './bus.ts'
import { findNear, getArrivals } from './relay.ts'
import { allStops, type AppState, parseState, pickNear } from './stops.ts'
import { inTurn } from './turn.ts'
import { type Board, glassesView } from './view.ts'

const STORAGE_KEY = 'busArrival.v1'
const LOCATE_MS = 8000
/** 위치를 다시 묻기까지 */
const LOCATE_GAP_MS = 60_000

async function start() {
  const bridge = inTurn(await waitForEvenAppBridge())
  // 읽기에 실패하면 여기서 멈춘다. 빈 상태로 열면 저장된 정류장을 덮어쓸 수 있다.
  let state = parseState((await bridge.getLocalStorage(STORAGE_KEY)) ?? '')
  let shown: number | null = state.stops[0]?.id ?? null
  /** 정류소 번호마다 받은 정보, 받지 못한 까닭, 마지막으로 요청한 때 */
  const boards = new Map<string, Board>()
  const errors = new Map<string, string>()
  const asked = new Map<string, number>()
  let touchedAt = Date.now()
  /** 사람이 정류장을 고른 때. 화면이 다시 켜진 것은 세지 않는다 */
  let pickedAt = -Infinity
  /** 가까운 정류장. 저장하지 않는다 */
  let near: NearStation[] = []
  let locatedAt = -Infinity
  let locating = false
  let writes: Promise<unknown> = Promise.resolve()
  let glasses: Awaited<ReturnType<typeof createGlasses>> | undefined

  const stops = () => allStops(state, near)
  const current = () => stops().find((x) => x.id === shown)
  function view() {
    const ars = current()?.ars ?? ''
    const now = Date.now()
    return glassesView(stops(), shown, boards.get(ars) ?? null, now, errors.get(ars) ?? '', isPaused(now, touchedAt),
      // 위치가 끝내 오지 않아도 안내가 멈춰 있지 않게 한다.
      locating && now - locatedAt < LOCATE_MS + 4000)
  }

  /** 가까운 정류장을 찾는다. move면 보던 정류장도 바꾼다. 그사이 사람이 조작했으면 그대로 둔다 */
  async function locate(move: boolean) {
    const from = Date.now()
    if (from - locatedAt < LOCATE_GAP_MS) return
    locatedAt = from
    locating = true
    try {
      const at = await bridge.getAppLocation({ accuracy: AppLocationAccuracy.High, timeoutMs: LOCATE_MS })
      const found = at ? await findNear(at.latitude, at.longitude) : []
      if (locatedAt !== from) return
      near = found
      if ((move && pickedAt <= from) || !current()) shown = pickNear(state, near) ?? current()?.id ?? state.stops[0]?.id ?? null
    } catch { /* 위치를 모르거나 서울 밖이면 저장한 정류장만 쓴다 */ }
    if (locatedAt === from) locating = false
    render()
  }

  async function ask(ars: string) {
    const from = Date.now()
    asked.set(ars, from)
    try {
      const { buses, next, age } = await getArrivals(ars)
      // 먼저 보낸 요청이 늦게 오면 새 정보를 덮어쓰지 않는다.
      if (asked.get(ars) !== from) return
      boards.set(ars, { at: Date.now() - age, buses, next })
      errors.delete(ars)
    } catch (error) {
      if (asked.get(ars) === from) errors.set(ars, (error as Error).message)
    }
    render()
  }
  function render(tapped = false) {
    const stop = current()
    if (stop && shouldAsk(Date.now(), asked.get(stop.ars), touchedAt, tapped)) void ask(stop.ars)
    const now = view()
    glasses?.show(now)
    phone.render(state, near, shown, now, (stop && boards.get(stop.ars)) || null)
  }

  function commit(next: AppState): Promise<boolean> {
    const ars = current()?.ars
    state = next
    // 가까운 정류장을 저장하면 저장한 쪽을 이어서 보여 준다.
    shown = stops().find((x) => x.id === shown)?.id ?? state.stops.find((x) => x.ars === ars)?.id ?? null
    if (!current()) shown = state.stops[0]?.id ?? null
    touchedAt = pickedAt = Date.now()
    const json = JSON.stringify(next)
    const saved = writes.then(() => bridge.setLocalStorage(STORAGE_KEY, json)).then((ok) => ok !== false, () => false)
    writes = saved
    void saved.then((ok) => phone.saved(ok))
    render()
    return saved
  }

  const phone = createPhone({
    getState: () => state,
    commit,
    choose(id) { shown = id; touchedAt = pickedAt = Date.now(); render(true) },
  })
  const accept = createInputFilter()
  bridge.onEvenHubEvent((event) => {
    const now = Date.now()
    const action = actionOf(event)
    if (!action || !accept(action, now)) return
    touchedAt = now
    if (action === 'next' || action === 'prev') {
      pickedAt = now
      const list = stops()
      const i = list.findIndex((x) => x.id === shown)
      const { length } = list
      if (length) shown = list[(i + (action === 'next' ? 1 : length - 1)) % length].id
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
