import { waitForEvenAppBridge } from '@evenrealities/even_hub_sdk'
import { createGlasses } from './glasses.ts'
import { actionOf, createInputFilter } from './input.ts'
import { add, cycle, emptyState, KINDS, parseState, type State, tap, timeText, UNDO, undo } from './mark.ts'
import { createPhone } from './phone.ts'
import { inTurn } from './turn.ts'
import { AWAKE_MS, glassesView } from './view.ts'

const STORAGE_KEY = 'momentMark.v1'

async function start() {
  const bridge = inTurn(await waitForEvenAppBridge())
  // 읽기에 실패하면 여기서 멈춘다. 빈 상태로 열면 남긴 기록을 덮어쓴다.
  let state = parseState((await bridge.getLocalStorage(STORAGE_KEY)) ?? '')
  let touchedAt = Date.now()
  /** 방금 한 일. 화면이 비워질 때까지 제목 자리에 둔다 */
  let said = ''
  let glasses: Awaited<ReturnType<typeof createGlasses>> | undefined

  const view = () => glassesView(state, Date.now(), touchedAt, said)
  const render = () => glasses?.show(view())

  function commit(next: State) {
    const before = state.marks.at(-1)
    state = next
    const last = state.marks.at(-1)
    if (last !== before) {
      said = last && (!before || last.at > before.at) ? `${timeText(last.at)} ${KINDS[last.kind]} 남김` : before ? `${timeText(before.at)} ${KINDS[before.kind]} 지움` : ''
      phone.render(state)
    }
    touchedAt = Date.now()
    void bridge.setLocalStorage(STORAGE_KEY, JSON.stringify(state)).then((saved) => phone.saved(saved), () => phone.saved(false))
    render()
  }

  const phone = createPhone({
    mark: (kind) => commit(add(state, kind, Date.now())),
    undo: () => commit(undo(state)),
    clear: () => commit(emptyState()),
  })

  const accept = createInputFilter()
  bridge.onEvenHubEvent((event) => {
    const action = actionOf(event)
    if (!action) return
    if (!accept(action, Date.now())) {
      // 밀기 직후의 누르기는 잘못 들어온 것일 수 있어 남기지 않는다. 버린 것은 알린다.
      if (action === 'tap') {
        said = '잠시 뒤 다시 누르세요'
        touchedAt = Date.now()
        render()
      }
      return
    }
    if (action === 'exit') void bridge.shutDownPageContainer(1)
    else if (action === 'refresh') {
      glasses?.invalidate()
      render()
    } else if (action === 'tap') {
      // 빈 화면에서 누른 것은 지우지 않고 남긴다.
      if (state.pick === UNDO && Date.now() - touchedAt >= AWAKE_MS) state = { ...state, pick: 0 }
      commit(tap(state, Date.now()))
    }
    else if (Date.now() - touchedAt >= AWAKE_MS) {
      // 빈 화면에서 민 것은 켜기만 한다. 무엇이 골라졌는지 보기 전에 바뀌지 않게 한다.
      touchedAt = Date.now()
      said = ''
      render()
    } else {
      said = ''
      commit(cycle(state, action === 'next' ? 1 : -1))
    }
  })

  // SDK 0.0.16은 전역 타이머를 바꾸므로 하나만 켜고 취소하지 않는다.
  setInterval(() => {
    // 화면이 비면 지우기는 풀어 둔다. 보지 않고 눌러 지우지 않게 한다.
    if (state.pick === UNDO && Date.now() - touchedAt >= AWAKE_MS) state = { ...state, pick: 0 }
    render()
  }, 500)
  phone.render(state)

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
