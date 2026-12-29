import { AppLocationAccuracy, waitForEvenAppBridge, type AppLocation } from '@evenrealities/even_hub_sdk'
import { createGlasses } from './glasses.ts'
import { actionOf, createInputFilter } from './input.ts'
import { createPhone } from './phone.ts'
import { act, type Action, addFix, parseState, stateText } from './run.ts'
import { inTurn } from './turn.ts'
import { glassesView, type Gps } from './view.ts'

const STORAGE_KEY = 'walkRun.v1'
const SAVE_MS = 10_000
const LOCATE = { accuracy: AppLocationAccuracy.High, timeoutMs: 8000 }
/** 이만큼 위치가 안 오면 다시 켠다 */
const SILENT_MS = 10_000
const LOST_MS = 25_000

async function start() {
  const bridge = inTurn(await waitForEvenAppBridge())
  // 읽기에 실패하면 여기서 멈춘다. 빈 상태로 열면 하던 기록을 덮어쓴다.
  let state = parseState((await bridge.getLocalStorage(STORAGE_KEY)) ?? '', Date.now())
  let page = 0
  let tracking = false
  /** 오차가 쓸 만한 위치를 마지막으로 받은 때 */
  let goodAt = -Infinity
  let heardAt = -Infinity
  let askedAt = -Infinity
  let failed = false
  let savedAt = 0
  let glasses: Awaited<ReturnType<typeof createGlasses>> | undefined

  function save() {
    savedAt = Date.now()
    return bridge.setLocalStorage(STORAGE_KEY, stateText(state, savedAt))
  }

  const gps = (now: number): Gps => (failed ? 'fail' : goodAt === -Infinity ? 'wait' : now - goodAt > LOST_MS ? 'lost' : 'ok')

  function render() {
    const now = Date.now()
    const view = glassesView(state, now, page, gps(now))
    glasses?.show(view)
    phone.render(state, now, gps(now))
  }

  function take(at: AppLocation) {
    const now = Date.now()
    heardAt = now
    failed = false
    if ((at.accuracy ?? 0) <= 35) goodAt = now
    const km = state.splits.length
    state = addFix(state, { lat: at.latitude, lon: at.longitude, accuracy: at.accuracy, at: now })
    if (state.splits.length > km) void save()
    render()
  }

  /** 위치 받기를 켠다. 켜져 있어도 다시 켜고 한 번 직접 묻는다 */
  async function watch() {
    askedAt = Date.now()
    tracking = true
    await bridge.stopAppLocationUpdates().catch(() => false)
    const on = await bridge.startAppLocationUpdates({ accuracy: LOCATE.accuracy, intervalMs: 2000 }).catch(() => false)
    const at = await bridge.getAppLocation(LOCATE).catch(() => null)
    if (state.phase !== 'running') return unwatch()
    if (at) take(at)
    else if (!on) failed = true
  }

  function unwatch() {
    tracking = false
    goodAt = heardAt = askedAt = -Infinity
    failed = false
    void bridge.stopAppLocationUpdates().catch(() => false)
  }

  function press(action: Action) {
    const before = state.phase
    state = act(state, action, Date.now())
    if (state.phase === before) return
    if (state.phase === 'idle' || (before === 'idle' && state.phase === 'running')) page = 0
    if (state.phase === 'running') void watch()
    else if (tracking) unwatch()
    void save()
    render()
  }

  const phone = createPhone({ press })

  bridge.onAppLocationChanged((at) => { if (state.phase === 'running') take(at) })
  const accept = createInputFilter()
  bridge.onEvenHubEvent((event) => {
    const action = actionOf(event)
    if (!action || !accept(action, Date.now())) return
    if (action === 'exit') {
      if (tracking) unwatch()
      void save().finally(() => bridge.shutDownPageContainer(1))
    } else if (action === 'refresh') {
      glasses?.invalidate()
      if (state.phase === 'running') void watch()
      render()
    } else if (action === 'tap') press('tap')
    else if (state.phase === 'paused') press('swipe')
    else if (state.phase !== 'idle') {
      page = 1 - page
      render()
    }
  })

  function tick() {
    const now = Date.now()
    if (state.phase === 'running') {
      if (now - Math.max(heardAt, askedAt) > SILENT_MS) void watch()
      if (now - savedAt > SAVE_MS) void save()
    }
    render()
  }
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && state.phase === 'running') void watch()
    if (document.hidden) void save()
    render()
  })
  // SDK 0.0.16은 전역 타이머를 바꾸므로 하나만 켜고 취소하지 않는다.
  setInterval(tick, 500)
  if (state.phase === 'running') void watch()
  render()

  try {
    glasses = await createGlasses(bridge, glassesView(state, Date.now(), page, gps(Date.now())))
    render()
  } catch (error) {
    console.error('안경 화면을 만들지 못함', error)
  }
}

start().catch((error) => {
  console.error(error)
  document.getElementById('loading')!.textContent = '앱을 열지 못했습니다. Even 앱에서 다시 열어 주세요.'
})
