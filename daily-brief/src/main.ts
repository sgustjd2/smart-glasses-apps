import { AppLocationAccuracy, waitForEvenAppBridge } from '@evenrealities/even_hub_sdk'
import { emptyBrief, type Brief, glassesView, momentKey, todayTasks, withBattery } from './brief.ts'
import { createGlasses } from './glasses.ts'
import { actionOf, createInputFilter } from './input.ts'
import { createPhone } from './phone.ts'
import { isPaused, NEWS_MS, POLL_MS, shouldAsk, WEATHER_MS } from './polling.ts'
import { getEvents, getJobs, getNews, getTasks, getWeather } from './relay.ts'
import { inTurn } from './turn.ts'

const LOCATE_MS = 8000

async function start() {
  const bridge = inTurn(await waitForEvenAppBridge())
  const brief = emptyBrief()
  let touchedAt = Date.now()
  let fresh = false
  /** 0은 브리핑, 1부터는 할 일 한 건씩 */
  let page = 0
  let moment = ''
  let glasses: Awaited<ReturnType<typeof createGlasses>> | undefined
  const asked: Partial<Record<keyof Brief, number>> = {}
  const running = new Set<keyof Brief>()

  let battery: number | undefined

  const view = () => withBattery(glassesView(brief, Date.now(), isPaused(Date.now(), touchedAt), page), battery)

  /** 위치를 확인하고 그곳의 예보를 받는다. 위치는 어디에도 저장하지 않는다 */
  async function weather() {
    const at = await bridge.getAppLocation({ accuracy: AppLocationAccuracy.Medium, timeoutMs: LOCATE_MS }).catch(() => null)
    return at ? getWeather(brief.weather, at.latitude, at.longitude) : { ...brief.weather, error: 'location' }
  }

  const loaders: { [K in keyof Brief]: [number, () => Promise<Brief[K]>] } = {
    events: [POLL_MS, () => getEvents(brief.events, fresh)],
    tasks: [POLL_MS, () => getTasks(brief.tasks)],
    jobs: [POLL_MS, () => getJobs(brief.jobs)],
    news: [NEWS_MS, () => getNews(brief.news)],
    // 받지 못했으면 1분 뒤에 다시 해 본다.
    weather: [WEATHER_MS, weather],
  }

  function load<K extends keyof Brief>(key: K, tapped: boolean) {
    const [every, get] = loaders[key]
    const now = Date.now()
    if (running.has(key) || !shouldAsk(now, asked[key], brief[key].error ? POLL_MS : every, touchedAt, tapped)) return
    running.add(key)
    asked[key] = now
    void get().then((part) => { brief[key] = part }).catch((error) => console.error(error)).finally(() => { running.delete(key); render() })
  }

  function render(tapped = false) {
    // 폰 화면이 꺼져도 안경은 보고 있을 수 있어, 가려져 있어도 받는다.
    fresh = tapped
    for (const key of Object.keys(loaders) as (keyof Brief)[]) load(key, tapped)
    // 일정이 시작되거나 가까워지면 할 일을 보던 중이어도 첫 화면으로 돌아온다.
    const key = momentKey(brief.events, Date.now())
    if (key !== moment) { moment = key; page = 0 }
    const now = view()
    glasses?.show(now)
    phone.render(now)
  }

  const phone = createPhone(() => { touchedAt = Date.now(); render(true) })
  /** 안경이 알려 주지 않으면 배터리 자리를 두지 않는다 */
  function charge(level: number | undefined) {
    if (typeof level !== 'number' || !(level >= 0 && level <= 100)) return
    battery = Math.round(level)
    render()
  }
  // 반지의 상태도 같은 곳으로 올 수 있어 안경의 일련번호와 같은 것만 받는다.
  let glassesSn: string | undefined
  const askGlasses = () => void bridge.getDeviceInfo().then((info) => {
    if (!info || info.isRing()) return
    glassesSn = info.sn
    charge(info.status?.batteryLevel)
  }).catch(() => {})
  bridge.onDeviceStatusChanged((status) => {
    if (glassesSn === undefined) askGlasses()
    else if (status.sn === glassesSn) charge(status.batteryLevel)
  })
  askGlasses()

  const accept = createInputFilter()
  bridge.onEvenHubEvent((event) => {
    const now = Date.now()
    const action = actionOf(event)
    if (!action || !accept(action, now)) return
    touchedAt = now
    if (action === 'exit') void bridge.shutDownPageContainer(1)
    if (action === 'refresh') glasses?.invalidate()
    const pages = todayTasks(brief.tasks, now).length + 1
    if (action === 'next' || action === 'prev') page = (Math.min(page, pages - 1) + (action === 'next' ? 1 : pages - 1)) % pages
    if (action === 'tap') page = 0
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
