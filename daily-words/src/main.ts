import { waitForEvenAppBridge } from '@evenrealities/even_hub_sdk'
import { createFlow } from './flow.ts'
import { createGlasses } from './glasses.ts'
import { actionOf, createInputFilter } from './input.ts'
import { createPhone } from './phone.ts'
import { add, dayOf, lacking, parseState, plan, type State } from './study.ts'
import { inTurn } from './turn.ts'
import { decorOf, glassesView } from './view.ts'

const STORAGE_KEY = 'dailyWords.v1'
/** 만드는 중이면 자주, 아니면 가끔 받아 본다 */
const SOON_MS = 5000
const LATER_MS = 60_000

async function start() {
  const bridge = inTurn(await waitForEvenAppBridge())
  // 읽기에 실패하면 여기서 멈춘다. 빈 상태로 열면 학습 기록을 덮어쓸 수 있다.
  let state = plan(parseState((await bridge.getLocalStorage(STORAGE_KEY)) ?? ''), dayOf(Date.now()))
  let making = false
  let trouble = ''
  let polledAt = -Infinity
  let polling = false
  let writes: Promise<unknown> = Promise.resolve()
  let glasses: Awaited<ReturnType<typeof createGlasses>> | undefined

  function render() {
    const v = { ...glassesView(state, making, trouble), ...decorOf(state) }
    glasses?.show(v)
    phone.render(state, v, trouble)
  }
  function commit(next: State) {
    if (next !== state) {
      state = next
      const json = JSON.stringify(next)
      const saved = writes.then(() => bridge.setLocalStorage(STORAGE_KEY, json)).then((ok) => ok !== false, () => false)
      writes = saved
      void saved.then((ok) => phone.saved(ok))
    }
    render()
  }
  async function poll() {
    if (polling || !lacking(state)) return
    polling = true
    polledAt = Date.now()
    try {
      const res = await fetch('/api/words', {
        method: 'POST', signal: AbortSignal.timeout(8000),
        body: JSON.stringify({ langs: state.langs, had: [...state.cards.map((c) => c.word.id), ...state.dropped], want: lacking(state) }),
      })
      const got = await res.json()
      if (!Array.isArray(got.words)) throw new Error('다른 서버')
      making = got.making
      trouble = ''
      commit(plan(add(state, got.words), dayOf(Date.now())))
    } catch {
      making = false
      trouble = '컴퓨터의 서버에 연결되지 않습니다'
      render()
    }
    polling = false
  }

  const phone = createPhone(() => state, (next) => { commit(plan(next, dayOf(Date.now()))); void poll() })
  const accept = createInputFilter()
  const flow = createFlow()
  bridge.onEvenHubEvent((event) => {
    const now = Date.now()
    const action = actionOf(event)
    if (!action || !accept(action, now)) return
    if (action === 'refresh') { glasses?.invalidate(); void poll() }
    commit(flow(state, action, now, dayOf(now)))
    if (action === 'exit') void writes.then(() => bridge.shutDownPageContainer(1))
  })

  document.addEventListener('visibilitychange', render)
  // SDK 0.0.16은 전역 타이머를 바꾸므로 하나만 켜고 취소하지 않는다.
  setInterval(() => {
    const now = Date.now()
    if (now - polledAt >= (making || trouble ? SOON_MS : LATER_MS)) void poll()
    // 날이 바뀌면 새로 짠다. 같은 날에는 하던 차례를 그대로 둔다.
    commit(state.day === dayOf(now) ? state : plan(state, dayOf(now)))
  }, 1000)
  void poll()

  try {
    glasses = await createGlasses(bridge, { ...glassesView(state, making, trouble), ...decorOf(state) })
    render()
  } catch (error) {
    console.error('안경 화면을 만들지 못함', error)
  }
}

start().catch((error) => {
  console.error(error)
  document.getElementById('loading')!.textContent = '앱을 열지 못했습니다. Even 앱에서 다시 열어 주세요.'
})
