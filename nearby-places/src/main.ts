import { AppLocationAccuracy, waitForEvenAppBridge } from '@evenrealities/even_hub_sdk'
import { createGlasses } from './glasses.ts'
import { actionOf, createInputFilter } from './input.ts'
import { createPhone } from './phone.ts'
import { type At, type Data, KINDS } from './places.ts'
import { shouldAsk } from './polling.ts'
import { inTurn } from './turn.ts'
import { glassesView, move } from './view.ts'

const STORAGE_KEY = 'nearbyPlaces.v1'
const LOCATE_MS = 8000

async function start() {
  const bridge = inTurn(await waitForEvenAppBridge())
  const saved = await bridge.getLocalStorage(STORAGE_KEY)
  let kind = Math.max(0, KINDS.findIndex((k) => k.id === saved))
  let data: Data | null = null
  let at: At | null = null
  /** 위치를 마지막으로 받은 때 */
  let fixedAt = 0
  let error = ''
  let askedAt: number | undefined
  let locating = false
  let touchedAt = Date.now()
  let glasses: Awaited<ReturnType<typeof createGlasses>> | undefined

  const view = () => glassesView({
    kind, data, at, error, age: Date.now() - fixedAt,
    // 위치가 끝내 오지 않아도 안내가 멈춰 있지 않게 한다.
    locating: locating && Date.now() - (askedAt ?? 0) < LOCATE_MS + 4000,
  })

  async function locate() {
    const from = Date.now()
    askedAt = from
    locating = true
    const next = await bridge.getAppLocation({ accuracy: AppLocationAccuracy.High, timeoutMs: LOCATE_MS }).catch(() => null)
    // 먼저 물은 답이 늦게 오면 새 위치를 덮어쓰지 않는다.
    if (askedAt !== from) return
    locating = false
    if (next) { at = { latitude: next.latitude, longitude: next.longitude }; fixedAt = Date.now() }
    // 자료를 못 읽었다는 안내는 지우지 않는다.
    if (data) error = next ? '' : '위치를 받지 못했습니다'
    render()
  }

  function load() {
    error = ''
    fetch('./places.json')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((loaded: Data) => { data = loaded; error = '' })
      .catch(() => { error = '장소 자료를 읽지 못했습니다' })
      .finally(() => render())
  }

  /** 사람이 누른 것. 화면이 가려졌다고 알려 와도 위치를 묻는다 */
  function tap() {
    touchedAt = Date.now()
    if (!data && error) load()
    if (shouldAsk(touchedAt, askedAt, touchedAt, true)) void locate()
    render()
  }

  function render() {
    // 화면이 가려져 있으면 스스로는 묻지 않는다.
    if (!document.hidden && shouldAsk(Date.now(), askedAt, touchedAt, false)) void locate()
    const next = view()
    glasses?.show(next)
    phone.render(kind, data, at, next)
  }

  function choose(next: number) {
    kind = next
    touchedAt = Date.now()
    void bridge.setLocalStorage(STORAGE_KEY, KINDS[kind].id)
    render()
  }

  const phone = createPhone({ choose, refresh: tap })
  const accept = createInputFilter()
  bridge.onEvenHubEvent((event) => {
    const action = actionOf(event)
    if (!action || !accept(action, Date.now())) return
    if (action === 'exit') return void bridge.shutDownPageContainer(1)
    if (action === 'next' || action === 'prev') return choose(move(kind, action === 'next' ? 1 : -1))
    if (action === 'refresh') glasses?.invalidate()
    tap()
  })

  document.addEventListener('visibilitychange', () => { if (document.hidden) render(); else tap() })
  // SDK 0.0.16은 전역 타이머를 바꾸므로 하나만 켜고 취소하지 않는다.
  setInterval(() => render(), 1000)
  render()

  load()

  try {
    glasses = await createGlasses(bridge, view())
    render()
  } catch (e) {
    console.error('안경 화면을 만들지 못함', e)
  }
}

start().catch((error) => {
  console.error(error)
  document.getElementById('loading')!.textContent = '앱을 열지 못했습니다. Even 앱에서 다시 열어 주세요.'
})
