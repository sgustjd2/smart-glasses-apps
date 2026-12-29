import { waitForEvenAppBridge } from '@evenrealities/even_hub_sdk'
import { createFlow } from './flow.ts'
import { createGlasses } from './glasses.ts'
import { actionOf, createInputFilter } from './input.ts'
import { type AppState, currentList, parseState, setDone } from './lists.ts'
import { createPhone } from './phone.ts'
import { inTurn } from './turn.ts'
import { glassesView } from './view.ts'

const STORAGE_KEY = 'checklist.v1'

async function start() {
  const bridge = inTurn(await waitForEvenAppBridge())
  // 읽기에 실패하면 여기서 멈춘다. 빈 상태로 열면 저장된 목록을 덮어쓸 수 있다.
  let state = parseState((await bridge.getLocalStorage(STORAGE_KEY)) ?? '')
  /** 안경에서 보고 있는 자리. null이면 처음 남은 것 */
  let at: number | null = null
  let writes: Promise<unknown> = Promise.resolve()
  let glasses: Awaited<ReturnType<typeof createGlasses>> | undefined

  function render() {
    const view = glassesView(currentList(state), at)
    glasses?.show(view)
    phone.render(state)
  }

  /** keep: 안경에서 바꾼 것이면 보던 자리를 지킨다 */
  function commit(next: AppState, keep = false): Promise<boolean> {
    state = next
    if (!keep) at = null
    const json = JSON.stringify(next)
    const saved = writes.then(() => bridge.setLocalStorage(STORAGE_KEY, json)).then((ok) => ok !== false, () => false)
    writes = saved
    void saved.then((ok) => phone.saved(ok))
    render()
    return saved
  }

  const phone = createPhone({ getState: () => state, commit })
  const accept = createInputFilter()
  const flow = createFlow()
  bridge.onEvenHubEvent((event) => {
    const now = Date.now()
    const action = actionOf(event)
    if (!action || !accept(action, now)) return
    // 화면이 늦을 때 보지 못한 것이 챙김으로 바뀌지 않게 한다.
    if (action === 'tap' && !glasses?.ready()) return
    const list = currentList(state)
    if (list) {
      const step = flow(list.items, at, action, now)
      at = step.at
      if (step.mark) void commit(setDone(state, list.id, step.mark.i, step.mark.done), true)
    }
    if (action === 'exit') void writes.then(() => bridge.shutDownPageContainer(1))
    if (action === 'refresh') glasses?.invalidate()
    render()
  })

  document.addEventListener('visibilitychange', render)
  // 실패한 안경 갱신을 다시 보낸다. SDK 0.0.16은 전역 타이머를 바꾸므로 하나만 켜고 취소하지 않는다.
  setInterval(render, 1000)
  render()

  try {
    glasses = await createGlasses(bridge, glassesView(currentList(state), at))
    render()
  } catch (error) {
    console.error('안경 화면을 만들지 못함', error)
  }
}

start().catch((error) => {
  console.error(error)
  document.getElementById('loading')!.textContent = '앱을 열지 못했습니다. Even 앱에서 다시 열어 주세요.'
})
