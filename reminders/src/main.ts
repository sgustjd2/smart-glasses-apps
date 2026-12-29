import { AudioInputSource, waitForEvenAppBridge } from '@evenrealities/even_hub_sdk'
import { createGlasses } from './glasses.ts'
import { actionOf, createInputFilter } from './input.ts'
import { createPhone } from './phone.ts'
import { shouldAsk } from './polling.ts'
import { addTask, completeTask, getTasks, hearSpeech, warmSpeech } from './relay.ts'
import { fitsBody } from './text.ts'
import { inTurn } from './turn.ts'
import { added, glassesView, initial, loaded, move, press } from './view.ts'
import { createVoice } from './voice.ts'

async function start() {
  const bridge = inTurn(await waitForEvenAppBridge())
  let state = initial
  let askedAt: number | undefined
  /** 목록을 마지막으로 받은 때. 폰에 기준 시각으로 보인다 */
  let loadedAt: number | undefined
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
      loadedAt = Date.now()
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

  const voice = createVoice({
    mic: (on) => void bridge.audioControl(on, AudioInputSource.Glasses).catch(() => console.error('마이크를 바꾸지 못함')),
    warm: () => void warmSpeech().catch(console.error),
    hear: hearSpeech,
    add: addTask,
    // ask는 앞서 보낸 목록 요청의 답을 버리게 한다.
    added: (id, title) => { state = added(state, id, title); void ask() },
    unsure: () => void ask(),
    changed: () => render(),
    fits: (text) => fitsBody(text).ok,
    now: Date.now,
  })

  function render() {
    voice.tick()
    // 폰 화면이 꺼져도 안경은 보고 있을 수 있어, 가려져 있어도 받는다.
    if (shouldAsk(Date.now(), askedAt, touchedAt, false)) void ask()
    const view = glassesView(state, Date.now(), voice.state)
    glasses?.show(view)
    phone.render(state, view, voice.state, loadedAt)
  }

  function tap() {
    touchedAt = Date.now()
    if (voice.state) return voice.tap()
    if (!state.tasks || state.error) {
      if (shouldAsk(touchedAt, askedAt, touchedAt, true)) void ask()
      if (!state.tasks) return render()
    }
    const next = press(state)
    state = next.state
    if (next.complete) void complete(next.complete)
    else if (next.listen) voice.start()
    else render()
  }

  const phone = createPhone({ complete: (id) => { touchedAt = Date.now(); void complete(id) }, refresh: () => { touchedAt = Date.now(); void ask() } })
  const accept = createInputFilter()
  bridge.onEvenHubEvent((event) => {
    if (event.audioEvent) return voice.audio(event.audioEvent.audioPcm)
    const action = actionOf(event)
    if (!action || !accept(action, Date.now())) return
    if (action === 'exit') { voice.cancel(); return void bridge.shutDownPageContainer(1) }
    if (action === 'tap') return tap()
    touchedAt = Date.now()
    if (action === 'refresh') { glasses?.invalidate(); voice.resume(); void ask() }
    else if (voice.state) voice.swipe()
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
    glasses = await createGlasses(bridge, glassesView(state, Date.now(), voice.state))
    render()
  } catch (error) {
    console.error('안경 화면을 만들지 못함', error)
  }
}

start().catch((error) => {
  console.error(error)
  document.getElementById('loading')!.textContent = '앱을 열지 못했습니다. Even 앱에서 다시 열어 주세요.'
})
