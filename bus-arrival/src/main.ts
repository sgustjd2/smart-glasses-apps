import { waitForEvenAppBridge } from '@evenrealities/even_hub_sdk'
import { createGlasses } from './glasses.ts'
import { actionOf, createInputFilter } from './input.ts'
import { createPhone } from './phone.ts'
import { isPaused, shouldAsk } from './polling.ts'
import { getArrivals } from './relay.ts'
import { type AppState, parseState } from './stops.ts'
import { type Board, glassesView } from './view.ts'

const STORAGE_KEY = 'busArrival.v1'

async function start() {
  const bridge = await waitForEvenAppBridge()
  // 읽기에 실패하면 여기서 멈춘다. 빈 상태로 열면 저장된 정류장을 덮어쓸 수 있다.
  let state = parseState((await bridge.getLocalStorage(STORAGE_KEY)) ?? '')
  let shown: number | null = state.stops[0]?.id ?? null
  /** 정류소 번호마다 받은 정보, 받지 못한 까닭, 마지막으로 요청한 때 */
  const boards = new Map<string, Board>()
  const errors = new Map<string, string>()
  const asked = new Map<string, number>()
  let touchedAt = Date.now()
  let writes: Promise<unknown> = Promise.resolve()
  let glasses: Awaited<ReturnType<typeof createGlasses>> | undefined

  const current = () => state.stops.find((x) => x.id === shown)
  function view() {
    const ars = current()?.ars ?? ''
    const now = Date.now()
    return glassesView(state.stops, shown, boards.get(ars) ?? null, now, errors.get(ars) ?? '', isPaused(now, touchedAt))
  }

  async function ask(ars: string) {
    const from = Date.now()
    asked.set(ars, from)
    try {
      const { buses, age } = await getArrivals(ars)
      // 먼저 보낸 요청이 늦게 오면 새 정보를 덮어쓰지 않는다.
      if (asked.get(ars) !== from) return
      boards.set(ars, { at: Date.now() - age, buses })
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
    phone.render(state, shown, now)
  }

  function commit(next: AppState): Promise<boolean> {
    state = next
    if (!current()) shown = state.stops[0]?.id ?? null
    touchedAt = Date.now()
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
    choose(id) { shown = id; touchedAt = Date.now(); render(true) },
  })
  const accept = createInputFilter()
  bridge.onEvenHubEvent((event) => {
    const now = Date.now()
    const action = actionOf(event)
    if (!action || !accept(action, now)) return
    touchedAt = now
    if (action === 'next' || action === 'prev') {
      const i = state.stops.findIndex((x) => x.id === shown)
      const { length } = state.stops
      if (length) shown = state.stops[(i + (action === 'next' ? 1 : length - 1)) % length].id
    }
    if (action === 'exit') void writes.then(() => bridge.shutDownPageContainer(1))
    if (action === 'refresh') glasses?.invalidate()
    render(action === 'tap' || action === 'refresh')
  })

  document.addEventListener('visibilitychange', () => render(document.visibilityState === 'visible'))
  // SDK 0.0.16은 전역 타이머를 바꾸므로 하나만 켜고 취소하지 않는다.
  setInterval(render, 1000)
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
