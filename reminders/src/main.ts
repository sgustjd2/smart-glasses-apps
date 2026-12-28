import { waitForEvenAppBridge } from '@evenrealities/even_hub_sdk'
import { createGlasses } from './glasses.ts'
import { actionOf, createInputFilter } from './input.ts'
import { createPhone } from './phone.ts'
import { shouldAsk } from './polling.ts'
import { completeTask, getTasks } from './relay.ts'
import { inTurn } from './turn.ts'
import { glassesView, initial, loaded, move, press } from './view.ts'

async function start() {
  const bridge = inTurn(await waitForEvenAppBridge())
  let state = initial
  let askedAt: number | undefined
  let touchedAt = Date.now()
  let glasses: Awaited<ReturnType<typeof createGlasses>> | undefined

  async function ask() {
    const from = Date.now()
    askedAt = from
    try {
      const tasks = await getTasks()
      // 먼저 보낸 요청이 늦게 오면 새 목록을 덮어쓰지 않는다.
      if (askedAt !== from) return
      state = loaded(state, tasks)
    } catch (e) {
      if (askedAt !== from) return
      state = { ...state, error: (e as Error).message }
    }
    render()
  }

  async function complete(id: string) {
    // 누른 것은 바로 빼고, 실패하면 다시 받아 되살린다. 앞서 보낸 목록 요청의 답은 버린다.
    askedAt = Date.now()
    state = loaded(state, state.tasks?.filter((t) => t.id !== id) ?? [])
    render()
    let failed = ''
    await completeTask(id).catch((e: Error) => { failed = `완료하지 못했습니다: ${e.message}` })
    await ask()
    if (failed) { state = { ...state, error: failed }; render() }
  }

  function render() {
    // 화면이 가려져 있으면 스스로는 받지 않는다.
    if (!document.hidden && shouldAsk(Date.now(), askedAt, touchedAt, false)) void ask()
    const view = glassesView(state, Date.now())
    glasses?.show(view)
    phone.render(state.tasks, view)
  }

  function tap() {
    touchedAt = Date.now()
    if (!state.tasks?.length || state.error) {
      if (shouldAsk(touchedAt, askedAt, touchedAt, true)) void ask()
      if (!state.tasks?.length) return render()
    }
    const next = press(state)
    state = next.state
    if (next.complete) void complete(next.complete)
    else render()
  }

  const phone = createPhone({ complete: (id) => { touchedAt = Date.now(); void complete(id) }, refresh: () => { touchedAt = Date.now(); void ask() } })
  const accept = createInputFilter()
  bridge.onEvenHubEvent((event) => {
    const action = actionOf(event)
    if (!action || !accept(action, Date.now())) return
    if (action === 'exit') return void bridge.shutDownPageContainer(1)
    if (action === 'tap') return tap()
    touchedAt = Date.now()
    if (action === 'refresh') { glasses?.invalidate(); void ask() }
    else state = move(state, action === 'next' ? 1 : -1)
    render()
  })

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) { touchedAt = Date.now(); void ask() }
    render()
  })
  // SDK 0.0.16은 전역 타이머를 바꾸므로 하나만 켜고 취소하지 않는다.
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
