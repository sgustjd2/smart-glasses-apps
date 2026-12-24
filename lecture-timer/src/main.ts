import { type EvenHubEvent, OsEventTypeList, waitForEvenAppBridge } from '@evenrealities/even_hub_sdk'
import { createGlasses } from './glasses.ts'
import { createPhone } from './phone.ts'
import { type AppState, nextSection, parseState, prevSection, serializeState, togglePlay } from './timer.ts'
import { glassesView } from './view.ts'

const STORAGE_KEY = 'lectureTimer.v1'
const SWIPE_GAP_MS = 500

async function start() {
  const bridge = await waitForEvenAppBridge()
  // 읽기에 실패하면 여기서 멈춘다. 빈 상태로 열면 저장된 구간을 덮어쓸 수 있다.
  let state = parseState((await bridge.getLocalStorage(STORAGE_KEY)) ?? '')
  let writes: Promise<unknown> = Promise.resolve()

  const phone = createPhone({ getState: () => state, commit })
  // 안경 화면은 맨 끝에 만든다. 안경이 없거나 응답이 늦어도 폰에서 구간을 고칠 수 있어야 한다.
  let glasses: Awaited<ReturnType<typeof createGlasses>> | undefined

  function render() {
    const view = glassesView(state, Date.now())
    glasses?.show(view)
    phone.render(state, view)
  }

  function commit(next: AppState) {
    if (next === state) return
    state = next
    const json = serializeState(next)
    writes = writes
      .then(() => bridge.setLocalStorage(STORAGE_KEY, json))
      .then((ok) => phone.saved(ok !== false), () => phone.saved(false))
    render()
  }

  let lastSwipe = 0
  function swipe(move: () => AppState) {
    const now = Date.now()
    const repeated = Math.abs(now - lastSwipe) < SWIPE_GAP_MS
    lastSwipe = now
    if (!repeated) commit(move())
  }

  bridge.onEvenHubEvent((event: EvenHubEvent) => {
    const envelope = event.sysEvent ?? event.textEvent
    if (!envelope) return
    // 누르기(0)는 값이 비어서 온다.
    switch (envelope.eventType ?? OsEventTypeList.CLICK_EVENT) {
      case OsEventTypeList.DOUBLE_CLICK_EVENT:
        void bridge.shutDownPageContainer(1)
        break
      case OsEventTypeList.CLICK_EVENT:
        commit(togglePlay(state, Date.now()))
        break
      case OsEventTypeList.SCROLL_BOTTOM_EVENT:
        swipe(() => nextSection(state, Date.now()))
        break
      case OsEventTypeList.SCROLL_TOP_EVENT:
        swipe(() => prevSection(state))
        break
      case OsEventTypeList.FOREGROUND_ENTER_EVENT:
        glasses?.invalidate()
        render()
        break
    }
  })

  document.addEventListener('visibilitychange', render)
  // SDK 0.0.16은 전역 타이머를 바꾸고 취소가 엉킬 수 있다. 하나만 켜고 취소하지 않는다.
  // 이 타이머는 다시 그릴 때만 쓴다. 시간은 항상 저장한 시각과의 차이로 구한다.
  setInterval(render, 1000)
  render()

  try {
    glasses = await createGlasses(bridge, glassesView(state, Date.now()))
    render()
  } catch (error) {
    console.error('안경 화면을 만들지 못함', error)
  }
}

start().catch((error) => {
  console.error(error)
  document.getElementById('loading')!.textContent = '앱을 열지 못했습니다. Even 앱에서 다시 열어 주세요.'
})
