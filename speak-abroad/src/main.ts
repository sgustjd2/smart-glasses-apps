import { waitForEvenAppBridge } from '@evenrealities/even_hub_sdk'
import { HIDE_AFTER_MS } from './device.ts'
import { type Effect, type Event, initialState, step } from './flow.ts'
import { createGlasses } from './glasses.ts'
import { toInput } from './input.ts'
import { type SoundStatus, createPhone } from './phone.ts'
import { type Lang, type Settings, groupsOf, parseSettings } from './phrases.ts'
import { createSpeaker } from './speaker.ts'
import { glassesView, pagesOf } from './view.ts'

const STORAGE_KEY = 'speakAbroad.v1'

async function start() {
  const bridge = await waitForEvenAppBridge()
  // 읽기에 실패하면 여기서 멈춘다. 빈 상태로 열면 추가한 문장을 덮어쓸 수 있다.
  let settings = parseSettings((await bridge.getLocalStorage(STORAGE_KEY)) ?? '')
  let writes: Promise<unknown> = Promise.resolve()
  let state = initialState()
  let glasses: Awaited<ReturnType<typeof createGlasses>> | undefined

  const speaker = createSpeaker()
  const phone = createPhone({
    settings: () => settings,
    change,
    read(text, lang) {
      // 안경에서 읽는 중이었다면 그쪽을 멈춘다
      dispatch({ type: 'background' })
      void aloud(text, lang)
    },
  })

  let reads = 0
  /** 폰이 읽게 하고, 폰 화면의 소리 안내를 실제 신호에 맞춘다. 폰 버튼에서 부를 때 소리가 막히지 않게 바로 읽는다 */
  async function aloud(text: string, lang: Lang, onStart = () => {}) {
    const id = ++reads
    const tell = (status: SoundStatus) => { if (id === reads) phone.sound(status) }
    tell('starting')
    const result = await speaker.speak(text, lang, settings.rate, () => {
      tell('speaking')
      onStart()
    })
    tell(result)
    return result
  }

  function loadLibrary() {
    dispatch({ type: 'library', groups: groupsOf(settings) })
  }

  /** 추가한 문장, 언어, 속도만 저장한다. 고르거나 읽은 기록은 남기지 않는다 */
  function change(next: Settings) {
    const sameLibrary = next.lang === settings.lang && next.mine === settings.mine && next.removed === settings.removed
    settings = next
    const json = JSON.stringify(next)
    writes = writes
      .then(() => bridge.setLocalStorage(STORAGE_KEY, json))
      .then((ok) => phone.saved(ok !== false), () => phone.saved(false))
    if (!sameLibrary) loadLibrary()
  }

  function dispatch(event: Event) {
    const next = step(state, event, performance.now())
    state = next.state
    render()
    next.effects.forEach(perform)
  }

  function render() {
    const view = glassesView(state, settings.lang)
    glasses?.show(view)
    phone.mirror(state.hidden ? '(화면 숨김. 아무 조작이나 하면 다시 보입니다)' : [view.head, view.main, view.sub, view.hint].join('\n'))
  }

  // SDK 0.0.16은 전역 타이머를 바꾸고 취소가 엉킬 수 있다. 취소하지 않고, 지난 신호는 번호로 걸러 낸다.
  const later = (ms: number, event: Event) => setTimeout(() => dispatch(event), ms)

  function perform(effect: Effect) {
    switch (effect.type) {
      case 'armTimer':
        later(effect.ms, { type: 'armed', speakId: effect.speakId })
        break
      case 'speak': {
        const { speakId, card } = effect
        void aloud(card.text, card.lang, () => dispatch({ type: 'speakStarted', speakId }))
          .then((result) => result !== 'stopped' && dispatch({ type: 'spoken', speakId, result }))
        break
      }
      case 'stopSpeak':
        speaker.stop()
        break
      case 'idleTimer':
        later(HIDE_AFTER_MS, { type: 'idle', turn: effect.turn })
        break
      case 'exit':
        void bridge.shutDownPageContainer(1)
        break
    }
  }

  bridge.onEvenHubEvent((event) => {
    const input = toInput(event)
    switch (input) {
      case 'press':
        // 문장이 안경에 다 나오지 않았으면 소리로 넘어가지 않는다
        if (state.screen.name === 'card' && state.screen.sound === 'off' && !glasses?.current()) render()
        else dispatch({ type: 'press' })
        break
      case 'next':
      case 'prev':
        dispatch({ type: 'swipe', direction: input, pages: state.screen.name === 'card' ? pagesOf(state.screen.card) : 1 })
        break
      case 'doublePress':
      case 'background':
        dispatch({ type: input })
        break
      case 'foreground':
        glasses?.invalidate()
        render()
        break
    }
  })

  loadLibrary()
  phone.ready()
  // 안경 화면은 맨 끝에 만든다. 안경이 없거나 응답이 늦어도 폰에서 문장을 고칠 수 있어야 한다.
  glasses = await createGlasses(bridge, glassesView(state, settings.lang))
  render()
}

start().catch(() => {
  document.getElementById('loading')!.textContent = '앱을 열지 못했습니다. Even 앱에서 다시 열어 주세요.'
})
