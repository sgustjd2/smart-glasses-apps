import { AudioInputSource, waitForEvenAppBridge } from '@evenrealities/even_hub_sdk'
import { type Effect, type Event, initialState, step, type Talk } from './flow.ts'
import { createGlasses } from './glasses.ts'
import { toInput } from './input.ts'
import { type SoundStatus, createPhone } from './phone.ts'
import { type Card, type Lang, type Settings, groupsOf, parseSettings } from './phrases.ts'
import { createSpeaker } from './speaker.ts'
import { createSegmenter, join } from './talk.ts'
import { glassesView, pagesOf, talkPages } from './view.ts'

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
      // 안경에서 읽는 중이었다면 그쪽을 멈춘다. 대화 화면은 그대로 둔다
      if (state.screen.name === 'card') dispatch({ type: 'background' })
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

  // '대화하기'. 소리는 이 앱을 띄워 준 컴퓨터로만 보내고 저장하지 않는다.
  const segmenter = createSegmenter()
  let said: Uint8Array[] = []
  let micOn = false
  let micBusy: Promise<unknown> = Promise.resolve()
  /** 상대 말은 온 순서대로 옮긴다 */
  let hearing: Promise<unknown> = Promise.resolve()

  function mic(on: boolean) {
    if (on === micOn) return
    micOn = on
    micBusy = micBusy.then(() => bridge.audioControl(on, AudioInputSource.Glasses)).catch(() => console.error('마이크를 바꾸지 못함'))
  }

  async function ask(path: 'say' | 'hear', body: Uint8Array<ArrayBuffer>) {
    const res = await fetch(`/api/${path}?lang=${settings.lang}`, { method: 'POST', body, signal: AbortSignal.timeout(60_000) })
    if (!res.ok) throw new Error(`서버 ${res.status}`)
    return (await res.json()) as { ko: string; text?: string; pron?: string }
  }

  function audio(pcm: Uint8Array) {
    const { screen } = state
    if (screen.name !== 'talk') return
    if (screen.phase === 'speaking') said.push(pcm.slice())
    if (screen.phase !== 'listening') return
    const heard = segmenter.push(pcm)
    if (heard) hear(screen.round, heard)
  }

  function hear(round: number, bytes: Uint8Array<ArrayBuffer>) {
    hearing = hearing.then(() => ask('hear', bytes)).then(
      ({ ko }) => dispatch({ type: 'heard', round, ko }),
      () => dispatch({ type: 'hearFailed', round }),
    )
  }

  async function convert(round: number) {
    const bytes = join(said)
    said = []
    const lang = settings.lang
    try {
      const { ko, text, pron } = await ask('say', bytes)
      const card: Card | null = ko && text ? { lang, ko, text, pron: pron ?? null } : null
      if (card) phone.answer(card)
      dispatch({ type: 'said', round, said: card })
    } catch {
      dispatch({ type: 'said', round, said: null, failed: 'server' })
    }
  }

  /** 컴퓨터의 서버가 준비됐는지 본다. 대화 중에는 화면이 바뀌지 않게 묻지 않는다 */
  async function check() {
    if (state.screen.name === 'talk') return
    let ready: boolean | null = null
    let failed = false
    try {
      const res = await fetch('/api/status', { signal: AbortSignal.timeout(4000) })
      const status = await res.json()
      ready = status.talk === true
      failed = status.failed === true
    } catch { /* 서버 없이 연 것 */ }
    phone.talk(ready ? '준비됐습니다. 안경 첫 화면에서 대화하기를 고르세요.'
      : failed ? '준비하지 못했습니다. 컴퓨터에 Ollama와 uv가 있는지 확인하세요. 1분 뒤에 다시 해 봅니다.'
      : ready === false ? '컴퓨터에서 준비하는 중입니다. 처음에는 몇 분 걸릴 수 있습니다.'
        : '지금은 쓸 수 없습니다. Apple 칩 맥에서 켠 서버로 앱을 열어야 합니다.')
    dispatch({ type: 'talk', ready: ready === true })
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
    // 첫 줄은 제목, 그다음이 밝은 글, 나머지는 흐리게 보여 준다.
    phone.mirror(state.hidden ? '(화면 숨김. 아무 조작이나 하면 다시 보입니다)' : [view.head, view.main, view.sub].join('\n'),
      state.hidden ? undefined : view.main.split('\n').length)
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
        later(effect.ms, { type: 'idle', turn: effect.turn })
        break
      case 'listen':
        segmenter.reset()
        said = []
        mic(true)
        break
      case 'record': {
        // 상대 말이 끝나자마자 눌렀으면 남은 말을 마저 옮긴다
        const rest = segmenter.flush()
        if (rest && state.screen.name === 'talk') hear(state.screen.round, rest)
        said = []
        mic(true)
        break
      }
      case 'convert':
        mic(false)
        void convert(effect.round)
        break
      case 'micOff':
        mic(false)
        said = []
        segmenter.reset()
        break
      case 'exit':
        void bridge.shutDownPageContainer(1)
        break
    }
  }

  const pages = () => state.screen.name === 'card' ? pagesOf(state.screen.card)
    : state.screen.name === 'talk' ? talkPages(state.screen as Talk) : 1

  bridge.onEvenHubEvent((event) => {
    if (event.audioEvent) return audio(event.audioEvent.audioPcm)
    const input = toInput(event)
    switch (input) {
      case 'press':
        // 문장이 안경에 다 나오지 않았으면 소리로 넘어가지 않는다
        if (state.screen.name === 'card' && state.screen.sound === 'off' && !glasses?.current()) render()
        else dispatch({ type: 'press' })
        break
      case 'next':
      case 'prev':
        dispatch({ type: 'swipe', direction: input, pages: pages() })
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
  void check()
  setInterval(() => void check(), 5000)
  // 안경 화면은 맨 끝에 만든다. 안경이 없거나 응답이 늦어도 폰에서 문장을 고칠 수 있어야 한다.
  glasses = await createGlasses(bridge, glassesView(state, settings.lang))
  render()
}

start().catch(() => {
  document.getElementById('loading')!.textContent = '앱을 열지 못했습니다. Even 앱에서 다시 열어 주세요.'
})
