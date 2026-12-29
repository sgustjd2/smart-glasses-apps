import { AudioInputSource, waitForEvenAppBridge } from '@evenrealities/even_hub_sdk'
import { createGlasses } from '../../subway-arrival/src/glasses.ts'
import { actionOf, createInputFilter } from '../../subway-arrival/src/input.ts'
import { inTurn } from '../../subway-arrival/src/turn.ts'
import { createListener, glassesView, HIDE_MS } from './caption.ts'
import { createPhone } from './phone.ts'
import { hearSpeech, warmSpeech } from './relay.ts'

async function start() {
  const bridge = inTurn(await waitForEvenAppBridge())
  let touchedAt = Date.now()
  let glasses: Awaited<ReturnType<typeof createGlasses>> | undefined

  const listener = createListener({
    mic: (on) => void bridge.audioControl(on, AudioInputSource.Glasses).catch(() => console.error('마이크를 바꾸지 못함')),
    warm: () => void warmSpeech().catch(console.error),
    hear: hearSpeech,
    // 받아 적은 때부터 다시 세어, 오래 걸려도 글이 바로 치워지지 않게 한다.
    changed: () => { touchedAt = Date.now(); render() },
    now: Date.now,
  })

  const view = () => glassesView(listener.phase, listener.captions, listener.at, Date.now(), touchedAt)
  function render() {
    listener.tick()
    glasses?.show(view())
    phone.render(listener.phase, listener.captions)
  }

  const phone = createPhone({ tap: () => listener.tap(), clear: () => listener.clear() })
  const accept = createInputFilter()
  bridge.onEvenHubEvent((event) => {
    if (event.audioEvent) return listener.audio(event.audioEvent.audioPcm)
    const action = actionOf(event)
    if (!action || !accept(action, Date.now())) return
    if (action === 'exit') { listener.cancel(); return void bridge.shutDownPageContainer(1) }
    const hidden = Date.now() - touchedAt >= HIDE_MS
    touchedAt = Date.now()
    if (action === 'tap') return listener.tap()
    if (action === 'refresh') { glasses?.invalidate(); listener.resume(); return render() }
    listener.swipe(action === 'next' ? 1 : -1, hidden)
  })
  document.addEventListener('visibilitychange', () => render())
  // SDK 0.0.16은 전역 타이머를 바꾸므로 하나만 켜고 취소하지 않는다.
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
