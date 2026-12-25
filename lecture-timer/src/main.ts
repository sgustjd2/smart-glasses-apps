import { waitForEvenAppBridge } from '@evenrealities/even_hub_sdk'
import { createGlasses } from './glasses.ts'
import { actionOf, createInputFilter } from './input.ts'
import { createPhone } from './phone.ts'
import type { ApplyResult } from './paste.ts'
import {
  type AppState, type Section, emptyState, nextSection, parseState, prevSection, serializeState, togglePlay,
} from './timer.ts'
import { inTurn } from './turn.ts'
import { glassesView } from './view.ts'

const STORAGE_KEY = 'lectureTimer.v1'

async function start() {
  const bridge = inTurn(await waitForEvenAppBridge())
  // 읽기에 실패하면 여기서 멈춘다. 빈 상태로 열면 저장된 구간을 덮어쓸 수 있다.
  let state = parseState((await bridge.getLocalStorage(STORAGE_KEY)) ?? '')
  let writes: Promise<unknown> = Promise.resolve()

  /** 앞선 저장이 끝난 뒤 저장하고, 성공했는지 알려 준다 */
  function save(next: AppState): Promise<boolean> {
    const json = serializeState(next)
    const result = writes
      .then(() => bridge.setLocalStorage(STORAGE_KEY, json))
      .then((ok) => ok !== false, () => false)
    writes = result
    return result
  }

  const phone = createPhone({ getState: () => state, commit, replaceSections })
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
    void save(next).then((ok) => phone.saved(ok))
    render()
  }

  /** 붙여넣은 구간으로 통째로 바꾼다. 저장에 성공한 뒤에만 화면을 바꾼다. */
  async function replaceSections(sections: Section[]): Promise<ApplyResult> {
    if (state.status !== 'idle') return 'locked'
    const before = state
    const next = { ...emptyState(), sections }
    if (!(await save(next))) return 'failed'
    // 저장하는 사이 안경에서 시작했으면 그 상태가 뒤이어 저장되므로 그대로 둔다.
    if (state !== before) return 'locked'
    state = next
    render()
    return 'saved'
  }

  const accept = createInputFilter()
  bridge.onEvenHubEvent((event) => {
    const now = Date.now()
    const action = actionOf(event)
    if (!action || !accept(action, now)) return
    switch (action) {
      case 'exit':
        void bridge.shutDownPageContainer(1)
        break
      case 'toggle':
        commit(togglePlay(state, now))
        break
      case 'next':
        commit(nextSection(state, now))
        break
      case 'prev':
        commit(prevSection(state))
        break
      case 'refresh':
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
