import { waitForEvenAppBridge } from '@evenrealities/even_hub_sdk'
import { createGlasses } from './glasses.ts'
import { actionOf, createInputFilter } from './input.ts'
import { createPhone } from './phone.ts'
import { shouldAsk } from './polling.ts'
import { byZone, chosen, type Rates } from './rates.ts'
import { getRates } from './relay.ts'
import { inTurn } from './turn.ts'
import { glassesView, move } from './view.ts'

const STORAGE_KEY = 'exchangeRate.v1'
/** 받지 못했으면 이만큼 뒤에 다시 해 본다 */
const RETRY_MS = 60_000

async function start() {
  const bridge = inTurn(await waitForEvenAppBridge())
  /** ''이면 시간대를 보고 고른다 */
  let pick = (await bridge.getLocalStorage(STORAGE_KEY)) ?? ''
  let rates: Rates | null = null
  let error = ''
  let page = 0
  let askedAt: number | undefined
  let writes: Promise<unknown> = Promise.resolve()
  let glasses: Awaited<ReturnType<typeof createGlasses>> | undefined

  const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone
  const view = () => glassesView({ currency: chosen(pick, zone()), rates, page, now: Date.now(), error })

  async function ask() {
    const from = Date.now()
    askedAt = from
    try {
      const next = await getRates()
      // 먼저 보낸 요청이 늦게 오면 새 환율을 덮어쓰지 않는다.
      if (askedAt !== from) return
      rates = next
      error = ''
    } catch (e) {
      if (askedAt !== from) return
      error = (e as Error).message
    }
    render()
  }

  function render(tapped = false) {
    const now = Date.now()
    const retry = error !== '' && now - (askedAt ?? now) >= RETRY_MS
    // 폰 화면이 꺼져도 안경은 보고 있을 수 있어, 가려져 있어도 받는다. 하루에 한 번 바뀌는 값이라 조작이 없어도 6시간마다 받는다.
    if (retry || shouldAsk(now, askedAt, now, tapped)) void ask()
    const next = view()
    glasses?.show(next)
    phone.render(pick, byZone(zone()), chosen(pick, zone()), rates, next, page)
  }

  const phone = createPhone((code) => {
    pick = code
    page = 0
    writes = writes.then(() => bridge.setLocalStorage(STORAGE_KEY, code)).then((ok) => ok !== false, () => false).then((ok) => phone.saved(ok))
    render()
  })
  const accept = createInputFilter()
  bridge.onEvenHubEvent((event) => {
    const action = actionOf(event)
    if (!action || !accept(action, Date.now())) return
    if (action === 'next' || action === 'prev') page = move(page)
    if (action === 'exit') void writes.then(() => bridge.shutDownPageContainer(1))
    if (action === 'refresh') { glasses?.invalidate(); page = 0 }
    render(action === 'tap' || action === 'refresh')
  })

  document.addEventListener('visibilitychange', () => render())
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
