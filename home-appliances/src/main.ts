import { waitForEvenAppBridge } from '@evenrealities/even_hub_sdk'
import { type Config, createApi } from './api.ts'
import { createGlasses } from './glasses.ts'
import { inputOf } from './input.ts'
import { createPhone } from './phone.ts'
import {
  type AppState, back, canHide, controlled, type Effect, enter, hide, initialState, listed, press, startRefresh, swipe,
} from './state.ts'
import { glassesView } from './view.ts'

/** 포장할 때 허용한 서버 주소. vite.config.ts가 넣는다 */
declare const __SERVER_URL__: string

const STORAGE_KEY = 'homeAppliances.v1'
const HIDE_AFTER_MS = 10_000

function parseConfig(json: string | undefined): Config | null {
  try {
    const { url, key } = JSON.parse(json ?? '')
    return typeof url === 'string' && typeof key === 'string' ? { url, key } : null
  } catch {
    return null
  }
}

async function start() {
  const bridge = await waitForEvenAppBridge()
  let config = parseConfig(await bridge.getLocalStorage(STORAGE_KEY))
  let state = initialState(config !== null)
  let glasses: Awaited<ReturnType<typeof createGlasses>> | undefined
  /** 조회 번호. 제어를 시작하거나 설정을 바꾸면 올려서, 먼저 떠난 조회의 옛 값을 버린다 */
  let epoch = 0
  let turn = 0

  const render = () => glasses?.show(glassesView(state, Date.now()))

  function set(next: AppState) {
    state = next
    render()
    // SDK 0.0.16은 타이머 취소가 엉킬 수 있다. 취소하지 않고 번호로 지난 것을 무시한다.
    const mine = ++turn
    setTimeout(() => {
      if (mine === turn && canHide(state)) { state = hide(state); render() }
    }, HIDE_AFTER_MS)
  }

  async function refresh() {
    if (!config || state.loading || state.screen.name === 'pending') return
    const mine = ++epoch
    set(startRefresh(state))
    const res = await createApi(config).list()
    if (mine !== epoch) return
    set(listed(state, res, Date.now()))
    phone.connected(res)
  }

  async function run(effect: Effect | null) {
    if (effect?.type === 'exit') void bridge.shutDownPageContainer(1)
    if (effect?.type === 'refresh') void refresh()
    if (effect?.type === 'control' && config) {
      epoch++
      set({ ...state, loading: false })
      const res = await createApi(config).control(effect.id, effect.action)
      set(controlled(state, res, Date.now()))
    }
  }

  const phone = createPhone(config, __SERVER_URL__, async (next) => {
    if ((await bridge.setLocalStorage(STORAGE_KEY, JSON.stringify(next))) === false) return false
    config = next
    epoch++
    // 처리 중인 명령의 결과는 버리지 않는다.
    if (state.screen.name === 'pending') return true
    set(initialState(true))
    void refresh()
    return true
  })

  bridge.onEvenHubEvent((event) => {
    const input = inputOf(event)
    const now = Date.now()
    if (input === 'enter') {
      glasses?.invalidate()
      set(enter(state, now))
      void refresh()
    } else if (input === 'up' || input === 'down') {
      const wasHidden = state.hidden
      set(swipe(state, input === 'down' ? 1 : -1, now))
      if (wasHidden && !state.hidden) void refresh()
    } else if (input) {
      const step = input === 'press' ? press(state, now) : back(state)
      if (step.state !== state) set(step.state)
      void run(step.effect)
    }
  })

  // 값이 얼마나 오래됐는지 다시 그리기만 한다. LG나 서버를 부르지 않는다.
  setInterval(render, 30_000)
  // 안경이 없거나 응답이 늦어도 폰에서 설정할 수 있게, 안경 화면은 맨 끝에 만든다.
  void refresh()
  glasses = await createGlasses(bridge, glassesView(state, Date.now()))
  render()
}

start().catch((error) => {
  console.error('시작 실패', error)
  document.getElementById('loading')!.textContent = '앱을 열지 못했습니다. Even 앱에서 다시 열어 주세요.'
})
