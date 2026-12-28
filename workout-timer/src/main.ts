import { waitForEvenAppBridge } from '@evenrealities/even_hub_sdk'
import { createGlasses } from './glasses.ts'
import { actionOf, createInputFilter } from './input.ts'
import { createPhone } from './phone.ts'
import { act, type Action, idle, parseState, type State, stateText } from './timer.ts'
import { inTurn } from './turn.ts'
import { glassesView } from './view.ts'

/** 폰이 앱을 다시 켜도 운동이 이어지도록 바뀔 때마다 저장한다 */
const STORAGE_KEY = 'workoutTimer.v1'

async function start() {
  const bridge = inTurn(await waitForEvenAppBridge())
  let state: State = parseState((await bridge.getLocalStorage(STORAGE_KEY)) ?? '', Date.now())
  let glasses: Awaited<ReturnType<typeof createGlasses>> | undefined

  function render() {
    const now = Date.now()
    const view = glassesView(state, now)
    glasses?.show(view)
    phone.render(state, now, view)
  }

  function commit(next: State) {
    void bridge.setLocalStorage(STORAGE_KEY, stateText(next))
    state = next
    render()
  }

  const press = (action: Action) => commit(act(state, action, Date.now()))
  const phone = createPhone({ press, choose: (i) => commit(idle(i)), stop: () => commit(idle(state.preset)) })

  const accept = createInputFilter()
  bridge.onEvenHubEvent((event) => {
    const action = actionOf(event)
    if (!action || !accept(action, Date.now())) return
    if (action === 'exit') void bridge.shutDownPageContainer(1)
    else if (action === 'refresh') { glasses?.invalidate(); render() }
    else press(action)
  })

  document.addEventListener('visibilitychange', render)
  // SDK 0.0.16은 전역 타이머를 바꾸므로 하나만 켜고 취소하지 않는다. 초가 제때 바뀌게 0.25초마다 본다.
  setInterval(render, 250)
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
