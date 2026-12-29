import { waitForEvenAppBridge } from '@evenrealities/even_hub_sdk'
import { act, FOLLOW, settle } from './flow.ts'
import { createGlasses } from './glasses.ts'
import { actionOf, createInputFilter } from './input.ts'
import { createPhone } from './phone.ts'
import { parsePlan, type Plan } from './plan.ts'
import { type AppState, focusOf, parseState, type Trip } from './trip.ts'
import { inTurn } from './turn.ts'
import { glassesView, hasMore, itemPages } from './view.ts'

const STORAGE_KEY = 'tripPlan.v1'

async function start() {
  const bridge = inTurn(await waitForEvenAppBridge())
  // 읽기에 실패하면 여기서 멈춘다. 빈 상태로 열면 저장된 일정을 덮어쓸 수 있다.
  let state = parseState((await bridge.getLocalStorage(STORAGE_KEY)) ?? '')
  let look = FOLLOW
  let plan: Plan | null = null
  let readTrip: Trip | undefined
  let writes: Promise<unknown> = Promise.resolve()
  let glasses: Awaited<ReturnType<typeof createGlasses>> | undefined

  function readCurrent() {
    const trip = state.trips.find((t) => t.id === state.current)
    if (trip === readTrip) return
    readTrip = trip
    look = FOLLOW
    // 연도가 없는 날짜는 저장한 날을 기준으로 읽는다. 시간이 지나도 다른 해로 바뀌지 않는다.
    plan = trip ? parsePlan(trip.text, trip.savedOn, trip.start) : null
  }

  function render() {
    readCurrent()
    const now = Date.now()
    look = settle(look, now)
    const view = glassesView(plan, look, now)
    glasses?.show(view)
    phone.render(state, view)
  }

  function commit(next: AppState): Promise<boolean> {
    state = next
    const json = JSON.stringify(next)
    const saved = writes.then(() => bridge.setLocalStorage(STORAGE_KEY, json)).then((ok) => ok !== false, () => false)
    writes = saved
    void saved.then((ok) => phone.saved(ok))
    render()
    return saved
  }

  const phone = createPhone({ getState: () => state, commit })
  const accept = createInputFilter()
  bridge.onEvenHubEvent((event) => {
    const now = Date.now()
    const action = actionOf(event)
    if (!action || !accept(action, now)) return
    if (action === 'exit') void writes.then(() => bridge.shutDownPageContainer(1))
    if (action === 'refresh') glasses?.invalidate()
    if (plan) {
      const focus = focusOf(plan, now).index
      const at = look.index ?? focus
      look = act(look, action, focus, plan.items.length, itemPages(plan, at).length, now, hasMore(plan, at))
    }
    render()
  })

  document.addEventListener('visibilitychange', render)
  // SDK 0.0.16은 전역 타이머를 바꾸고 취소가 엉킬 수 있다. 하나만 켜고 취소하지 않는다.
  setInterval(render, 1000)
  render()

  try {
    glasses = await createGlasses(bridge, glassesView(plan, look, Date.now()))
    render()
  } catch (error) {
    console.error('안경 화면을 만들지 못함', error)
  }
}

start().catch((error) => {
  console.error(error)
  document.getElementById('loading')!.textContent = '앱을 열지 못했습니다. Even 앱에서 다시 열어 주세요.'
})
