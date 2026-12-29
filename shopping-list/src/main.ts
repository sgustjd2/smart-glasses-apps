import { AudioInputSource, waitForEvenAppBridge } from '@evenrealities/even_hub_sdk'
import { isModelStored } from './asr/model-store.ts'
import type { FromWorker, ToWorker } from './asr/worker.ts'
import { type Cart, parseCart } from './cart.ts'
import { CHOOSE_GUARD_MS, LISTEN_MAX_MS, TAP_GUARD_MS } from './device.ts'
import { createFlow, failed, type Flow, heard, HOME } from './flow.ts'
import { createGlasses } from './glasses.ts'
import { actionOf, createInputFilter } from './input.ts'
import { createListener } from './listener.ts'
import { createPhone } from './phone.ts'
import { inTurn } from './turn.ts'
import { glassesView, pagesOf } from './view.ts'

const CART_KEY = 'shoppingList.v1'
const LOADING_KEY = 'shoppingList.voiceLoading'
const NO_SOUND = '마이크 소리가 들어오지 않습니다\n폰에서 마이크 설정을 확인해 주세요'

async function start() {
  const bridge = inTurn(await waitForEvenAppBridge())
  // 읽기에 실패하면 여기서 멈춘다. 빈 상태로 열면 담은 목록을 덮어쓸 수 있다.
  let flow: Flow = { cart: parseCart((await bridge.getLocalStorage(CART_KEY)) ?? ''), phase: HOME, voice: 'none' }
  let writes: Promise<unknown> = Promise.resolve()
  let glasses: Awaited<ReturnType<typeof createGlasses>> | undefined
  let worker: Worker | null = null
  let listener = createListener()
  let asked = 0
  let swipedAt = -Infinity
  let micSource = AudioInputSource.Glasses
  let micBusy: Promise<unknown> = Promise.resolve()

  function save(cart: Cart): Promise<boolean> {
    const json = JSON.stringify(cart)
    const result = writes.then(() => bridge.setLocalStorage(CART_KEY, json)).then((ok) => ok !== false, () => false)
    writes = result
    return result
  }

  function render() {
    const now = Date.now()
    const fresh = flow.phase.at === 'choose' && now - flow.phase.since < CHOOSE_GUARD_MS
    const view = glassesView(flow, fresh || Math.abs(now - swipedAt) < TAP_GUARD_MS)
    glasses?.show(view)
    phone.render(flow, view)
  }

  /** 켜고 끄는 순서가 뒤바뀌지 않게 앞의 요청이 끝난 뒤 보낸다 */
  function mic(on: boolean): Promise<boolean> {
    // 듣는 중에 설정이 바뀌어도 켰던 마이크를 끈다.
    if (on) micSource = flow.cart.phoneMic ? AudioInputSource.Phone : AudioInputSource.Glasses
    const source = micSource
    const result = micBusy.then(() => bridge.audioControl(on, source)).then((ok) => ok !== false, () => false)
    micBusy = result
    return result
  }

  /** 듣기를 시작하거나 끝낼 때 마이크와 인식기를 맞춘다 */
  function moved(from: Flow, to: Flow) {
    if (from.phase.at !== 'listen' && to.phase.at === 'listen') {
      listener = createListener()
      void mic(true).then((ok) => { if (!ok) commit(failed(flow, '마이크를 켜지 못했습니다\n폰에서 마이크 권한을 확인해 주세요')) })
    }
    if (from.phase.at === 'listen' && to.phase.at !== 'listen') void mic(false)
    if (from.phase.at !== 'think' && to.phase.at === 'think') {
      const samples = listener.samples()
      if (!samples || !worker) return commit(failed(flow, NO_SOUND))
      worker.postMessage({ type: 'hear', id: ++asked, samples, names: to.cart.names } satisfies ToWorker)
    }
  }

  function commit(next: Flow): Promise<boolean> {
    if (next === flow) return Promise.resolve(true)
    const from = flow
    flow = next
    const saved = from.cart === next.cart ? Promise.resolve(true) : save(next.cart)
    if (from.cart !== next.cart) void saved.then((ok) => phone.saved(ok))
    void moved(from, next)
    render()
    return saved
  }

  async function startVoice() {
    if (worker) return
    commit({ ...flow, voice: 'loading' })
    phone.voice('음성 인식을 준비하고 있습니다.', false)
    await bridge.setLocalStorage(LOADING_KEY, '1')
    const stop = (message: string) => {
      console.error('음성 인식 오류', message)
      void bridge.setLocalStorage(LOADING_KEY, '')
      worker?.terminate()
      worker = null
      commit({ ...failed(flow, '음성 인식이 멈췄습니다\n폰에서 다시 켜 주세요'), voice: 'none' })
      phone.voice(`음성 인식을 켜지 못했습니다. 글로 적는 것은 계속 됩니다. (${message})`, true)
    }
    worker = new Worker(new URL('./asr/worker.ts', import.meta.url), { type: 'module' })
    worker.onerror = (e) => stop(e.message || '인식기를 불러오지 못함')
    worker.onmessage = ({ data: m }: MessageEvent<FromWorker>) => {
      if (m.type === 'progress') phone.voice(`음성 모델을 받는 중입니다. ${Math.floor(m.ratio * 100)}%`, false)
      else if (m.type === 'heard') { if (m.id === asked) commit(heard(flow, m.entries, Date.now())) }
      else if (m.type === 'error') stop(m.message)
      else {
        void bridge.setLocalStorage(LOADING_KEY, '')
        commit({ ...flow, voice: 'ready' })
        phone.voice('준비됐습니다. 안경이나 반지를 누르고 말하세요.', false)
      }
    }
    worker.postMessage({ type: 'init' } satisfies ToWorker)
  }

  const phone = createPhone({
    getCart: () => flow.cart,
    commit: (cart) => commit({ ...flow, cart }),
    startVoice: () => void startVoice(),
  })
  const accept = createInputFilter()
  const act = createFlow()
  bridge.onEvenHubEvent((event) => {
    if (event.audioEvent) {
      if (flow.phase.at === 'listen' && listener.push(event.audioEvent.audioPcm)) commit({ ...flow, phase: { at: 'think' } })
      return
    }
    const now = Date.now()
    const action = actionOf(event)
    if (!action || !accept(action, now)) return
    if (action === 'next' || action === 'prev') swipedAt = now
    const saved = commit(act(flow, action, pagesOf(flow.cart), now))
    if (action === 'exit') void Promise.all([saved, micBusy]).then(() => bridge.shutDownPageContainer(1))
    if (action === 'refresh') glasses?.invalidate()
    render()
  })

  document.addEventListener('visibilitychange', render)
  // SDK 0.0.16은 전역 타이머를 바꾸고 취소가 엉킬 수 있다. 하나만 켜고 취소하지 않는다.
  setInterval(() => {
    // 소리가 아예 안 들어와도 듣기를 끝낸다.
    if (flow.phase.at === 'listen' && Date.now() - flow.phase.since > LISTEN_MAX_MS + 2000) commit({ ...flow, phase: { at: 'think' } })
    render()
  }, 300)
  render()

  try {
    glasses = await createGlasses(bridge, glassesView(flow, false))
    render()
  } catch (error) {
    console.error('안경 화면을 만들지 못함', error)
  }

  // 지난번에 준비하다 앱이 꺼졌으면(메모리 부족 등) 저절로 켜지 않는다. 열 때마다 꺼지는 것을 막는다.
  const crashed = (await bridge.getLocalStorage(LOADING_KEY)) === '1'
  const stored = await isModelStored().catch(() => null)
  if (crashed) phone.voice('지난번에 음성 인식을 준비하다 앱이 꺼졌습니다. 글로 적는 것은 그대로 됩니다.', true)
  else if (stored === null) phone.voice('이 폰에서는 음성 모델을 저장할 수 없습니다. 글로 적어 주세요.', false)
  else if (stored) void startVoice()
  else phone.voice('처음 한 번 음성 모델 76MB를 받습니다. Wi-Fi에서 받고, 끝날 때까지 화면을 켜 두세요. 소리는 폰 안에서만 처리합니다.', true)
}

start().catch((error) => {
  console.error(error)
  document.getElementById('loading')!.textContent = '앱을 열지 못했습니다. Even 앱에서 다시 열어 주세요.'
})
