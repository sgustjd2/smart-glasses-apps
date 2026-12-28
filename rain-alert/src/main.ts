import { AppLocationAccuracy, waitForEvenAppBridge } from '@evenrealities/even_hub_sdk'
import { createGlasses } from './glasses.ts'
import { actionOf, createInputFilter } from './input.ts'
import { createPhone } from './phone.ts'
import { isPaused, shouldAsk } from './polling.ts'
import { getForecast } from './relay.ts'
import { inTurn } from './turn.ts'
import { type Board, glassesView, move } from './view.ts'

const LOCATE_MS = 8000
/** 받지 못했으면 이만큼 뒤에 다시 해 본다 */
const RETRY_MS = 60_000

async function start() {
  const bridge = inTurn(await waitForEvenAppBridge())
  let board: Board | null = null
  let error = ''
  let page = 0
  let askedAt: number | undefined
  let locating = false
  let failed = false
  let touchedAt = Date.now()
  let glasses: Awaited<ReturnType<typeof createGlasses>> | undefined

  const view = () => {
    const now = Date.now()
    // 위치가 끝내 오지 않아도 안내가 멈춰 있지 않게 한다.
    return glassesView({ board, page, now, error, paused: isPaused(now, touchedAt), locating: locating && now - (askedAt ?? now) < LOCATE_MS + 4000 })
  }

  /** 위치를 확인하고 그곳의 예보를 받는다. 위치는 어디에도 저장하지 않는다 */
  async function ask() {
    const from = Date.now()
    askedAt = from
    locating = true
    const at = await bridge.getAppLocation({ accuracy: AppLocationAccuracy.Medium, timeoutMs: LOCATE_MS }).catch(() => null)
    // 먼저 보낸 요청이 늦게 오면 새 예보를 덮어쓰지 않는다.
    if (askedAt !== from) return
    if (at) {
      try {
        const { forecast, age } = await getForecast(at.latitude, at.longitude)
        if (askedAt !== from) return
        board = { at: Date.now() - age, forecast }
        error = ''
      } catch (e) {
        if (askedAt !== from) return
        error = (e as Error).message
      }
    } else {
      // 가진 예보가 있으면 그대로 보여 주고, 왜 새로 받지 못했는지 알린다.
      error = board ? '위치를 받지 못했습니다' : ''
    }
    locating = false
    failed = !at || error !== ''
    render()
  }

  function render(tapped = false) {
    // 화면이 가려져 있으면 받지 않는다.
    const at = Date.now()
    const retry = failed && !isPaused(at, touchedAt) && at - (askedAt ?? at) >= RETRY_MS
    if (!document.hidden && (retry || shouldAsk(at, askedAt, touchedAt, tapped))) void ask()
    const now = view()
    glasses?.show(now)
    phone.render(board, now)
  }

  const phone = createPhone(() => { touchedAt = Date.now(); render(true) })
  const accept = createInputFilter()
  bridge.onEvenHubEvent((event) => {
    const now = Date.now()
    const action = actionOf(event)
    if (!action || !accept(action, now)) return
    touchedAt = now
    if (action === 'next' || action === 'prev') page = move(page, action === 'next' ? 1 : -1)
    if (action === 'exit') void bridge.shutDownPageContainer(1)
    if (action === 'refresh') { glasses?.invalidate(); page = 0 }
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
