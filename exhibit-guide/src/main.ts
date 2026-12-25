import { waitForEvenAppBridge } from '@evenrealities/even_hub_sdk'
import { createGlasses } from './glasses.ts'
import { actionOf, createInputFilter } from './input.ts'
import { createPhone } from './phone.ts'
import { type AppState, type Exhibit, parseState, parseTour } from './tour.ts'
import { inTurn } from './turn.ts'
import { glassesView } from './view.ts'

const STORAGE_KEY = 'exhibitGuide.v1'

async function start() {
  const bridge = inTurn(await waitForEvenAppBridge())
  // 읽기에 실패하면 여기서 멈춘다. 빈 상태로 열면 저장된 전시를 덮어쓸 수 있다.
  let state = parseState((await bridge.getLocalStorage(STORAGE_KEY)) ?? '')
  let list: Exhibit[] = parseTour(state.text)
  let page = 0
  let writes: Promise<unknown> = Promise.resolve()
  let glasses: Awaited<ReturnType<typeof createGlasses>> | undefined

  const view = () => glassesView(state, list, page, glasses?.canMap() ?? true)
  function render() {
    const now = view()
    glasses?.show(now)
    phone.render(state, list, now)
  }
  function commit(next: AppState): Promise<boolean> {
    if (next.text !== state.text) list = parseTour(next.text)
    if (next.index !== state.index || next.text !== state.text) page = 0
    state = next
    const json = JSON.stringify(next)
    const saved = writes.then(() => bridge.setLocalStorage(STORAGE_KEY, json)).then((ok) => ok !== false, () => false)
    writes = saved
    void saved.then((ok) => phone.saved(ok))
    render()
    return saved
  }

  const phone = createPhone({ getState: () => state, getList: () => list, commit })
  const accept = createInputFilter()
  bridge.onEvenHubEvent((event) => {
    const action = actionOf(event)
    if (!action || !accept(action, Date.now())) return
    if (action === 'exit') void writes.then(() => bridge.shutDownPageContainer(1))
    if (action === 'refresh') glasses?.invalidate()
    if (action === 'tap') page = (page + 1) % view().pages
    if ((action === 'next' || action === 'prev') && list.length) {
      const index = Math.min(Math.max(state.index + (action === 'next' ? 1 : -1), 0), list.length - 1)
      if (index !== state.index) void commit({ ...state, index })
    }
    render()
  })

  document.addEventListener('visibilitychange', render)
  // SDK 0.0.16은 전역 타이머를 바꾸므로 하나만 켜고 취소하지 않는다. 보내지 못한 화면을 다시 보낸다.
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
