import { waitForEvenAppBridge } from '@evenrealities/even_hub_sdk'
import { createGlasses } from './glasses.ts'
import { actionOf, createInputFilter } from './input.ts'
import { createPhone } from './phone.ts'
import { act, glassesView, type Recap, sectionsOf, START } from './recap.ts'
import { inTurn } from './turn.ts'

const POLL_MS = 60_000
const TAP_GAP_MS = 5000
/** 조작이 없으면 이만큼 지나 멈춘다 */
const IDLE_MS = 10 * 60_000

async function getRecap(): Promise<Recap> {
  const response = await fetch('api/recap', { signal: AbortSignal.timeout(45_000), cache: 'no-store' })
  if (!response.ok) throw new Error(String(response.status))
  return response.json()
}

async function start() {
  const bridge = inTurn(await waitForEvenAppBridge())
  let recap: Recap | undefined
  let state = START
  let offline = false
  let touchedAt = Date.now()
  let asked = -Infinity
  let asking = false
  let glasses: Awaited<ReturnType<typeof createGlasses>> | undefined

  const view = () => glassesView(recap, state, Date.now(), offline ? 'offline' : Date.now() - touchedAt >= IDLE_MS ? 'paused' : '')

  function load(tapped: boolean) {
    const now = Date.now()
    const due = tapped ? now - asked >= TAP_GAP_MS : now - touchedAt < IDLE_MS && now - asked >= POLL_MS
    if (asking || !due) return
    asking = true
    asked = now
    void getRecap()
      .then((next) => { recap = next; offline = false })
      .catch((error) => { console.error(error); offline = true })
      .finally(() => { asking = false; render() })
  }

  function render(tapped = false) {
    load(tapped)
    const now = view()
    glasses?.show(now)
    phone.render(recap, now)
  }

  const phone = createPhone(() => { touchedAt = Date.now(); render(true) })
  const accept = createInputFilter()
  bridge.onEvenHubEvent((event) => {
    const now = Date.now()
    const action = actionOf(event)
    if (!action || !accept(action, now)) return
    touchedAt = now
    if (action === 'exit') void bridge.shutDownPageContainer(1)
    else if (action === 'refresh') glasses?.invalidate()
    else state = act(state, action, recap ? sectionsOf(recap) : [])
    render(action === 'tap' || action === 'refresh')
  })

  document.addEventListener('visibilitychange', () => render(!document.hidden))
  // SDK 0.0.16은 전역 타이머를 바꾸므로 하나만 켜고 취소하지 않는다.
  setInterval(() => render(), 1000)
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
