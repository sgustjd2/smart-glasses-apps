import { AppLocationAccuracy, waitForEvenAppBridge } from '@evenrealities/even_hub_sdk'
import { toLayout } from '../../subway-arrival/src/glasses.ts'
import { createScene } from '../../subway-arrival/src/scene.ts'
import { actionOf, createInputFilter } from '../../subway-arrival/src/input.ts'
import { isPaused, shouldAsk } from '../../subway-arrival/src/polling.ts'
import { inTurn } from '../../subway-arrival/src/turn.ts'
import { type CommuteView, NO_PINS, pageAt, pagesOf, parsePins, pickStation, pickStop, type Pins, viewOf, type World } from './commute.ts'
import { createPhone } from './phone.ts'
import { busesAt, nearStations, nearStops, RelayFailure, trainsAt } from './relay.ts'

const STORAGE_KEY = 'commute.v1'
const LOCATE_MS = 8000
/** 위치를 다시 묻기까지. 앞에서 못 찾았으면 짧게 둔다 */
const LOCATE_GAP_MS = 60_000
const RETRY_GAP_MS = 5000
/** 걸어가는 동안 저절로 다시 찾는 간격 */
const RELOCATE_MS = 150_000

async function start() {
  const bridge = inTurn(await waitForEvenAppBridge())
  let pins: Pins = NO_PINS
  try { pins = parsePins((await bridge.getLocalStorage(STORAGE_KEY)) ?? '') } catch { /* 고른 곳 없이 연다 */ }
  const world: World = { stations: [], stops: [], trains: new Map(), buses: new Map(), errors: new Map() }
  /** 보고 있는 장. ''이면 첫 장 */
  let page = ''
  /** 마지막으로 요청한 때 */
  const asked = new Map<string, number>()
  let touchedAt = Date.now()
  let locatedAt = -Infinity
  let locating = false
  /** 마지막으로 찾을 때 빠진 것이 있었는지 */
  let missed = false
  /** 가까운 곳이 하나도 없는 까닭 */
  let empty = '가까운 역과 정류장이 없습니다'
  let glasses: Awaited<ReturnType<typeof createScene<CommuteView>>> | undefined

  const view = () => {
    const now = Date.now()
    // 위치가 끝내 오지 않아도 안내가 멈춰 있지 않게 한다.
    return viewOf(world, pins, page, { now, paused: isPaused(now, touchedAt), locating: locating && now - locatedAt < LOCATE_MS + 4000, empty })
  }

  async function locate() {
    const from = Date.now()
    if (from - locatedAt < (missed ? RETRY_GAP_MS : LOCATE_GAP_MS)) return
    locatedAt = from
    locating = true
    try {
      const at = await bridge.getAppLocation({ accuracy: AppLocationAccuracy.High, timeoutMs: LOCATE_MS })
      if (!at) throw new Error('위치 없음')
      // 한쪽이 안 돼도 다른 쪽은 보여 준다.
      const [stations, stops] = await Promise.allSettled([nearStations(at.latitude, at.longitude), nearStops(at.latitude, at.longitude)])
      if (locatedAt !== from) return
      const codeOf = (r: PromiseSettledResult<unknown>) => (r.status === 'rejected' && r.reason instanceof RelayFailure ? r.reason.code : '')
      // 연결이 잠깐 끊긴 것이면 앞에서 찾은 곳을 그대로 둔다.
      const keep = (code: string) => !!code && code !== 'nokey' && code !== 'bad'
      if (!keep(codeOf(stations))) world.stations = stations.status === 'fulfilled' ? stations.value.slice(0, 2) : []
      if (!keep(codeOf(stops))) world.stops = stops.status === 'fulfilled' ? stops.value.slice(0, 3) : []
      const failed = [stations, stops].find((r) => keep(codeOf(r)))
      // 한쪽만 안 될 때도 까닭을 폰에 남긴다.
      for (const [side, r] of [['subway', stations], ['bus', stops]] as const) {
        if (keep(codeOf(r))) world.errors.set(`near|${side}`, ((r as PromiseRejectedResult).reason as Error).message)
        else world.errors.delete(`near|${side}`)
      }
      missed = !!failed || !(world.stations.length || world.stops.length)
      empty = codeOf(stations) === 'nokey' && codeOf(stops) === 'nokey' ? "'지하철 도착'이나 '버스 도착'에\n인증키를 넣어 주세요"
        : failed?.status === 'rejected' ? `${(failed.reason as Error).message}\n누르면 다시 찾기`
          : '가까운 역과 정류장이 없습니다'
    } catch {
      missed = true
      if (locatedAt === from) empty = '위치를 받지 못했습니다\n누르면 다시 찾기'
    }
    if (locatedAt === from) locating = false
    render()
  }

  /** 먼저 보낸 요청이 늦게 오면 새 정보를 덮어쓰지 않는다. load는 받은 것을 넣는 함수를 돌려준다 */
  async function ask(key: string, load: () => Promise<() => void>) {
    const from = Date.now()
    asked.set(key, from)
    try {
      const apply = await load()
      if (asked.get(key) !== from) return
      apply()
      world.errors.delete(key)
    } catch (error) {
      if (asked.get(key) === from) world.errors.set(key, (error as Error).message)
    }
    render()
  }
  const askTrains = (name: string) => ask(`subway|${name}`, async () => {
    const { trains, age } = await trainsAt(name)
    return () => world.trains.set(name, { at: Date.now() - age, trains })
  })
  const askBuses = (ars: string) => ask(`bus|${ars}`, async () => {
    const { buses, next, age } = await busesAt(ars)
    return () => world.buses.set(ars, { at: Date.now() - age, buses, next })
  })

  /** 첫 화면의 역·정류장과 보고 있는 장의 것만 받는다. 하루 요청 한도를 아낀다 */
  function poll(tapped: boolean) {
    const pages = pagesOf(world, pins)
    const current = page ? pages[pageAt(pages, page)] : pages[0]
    const wanted = new Map<string, () => Promise<void>>()
    for (const name of [pickStation(world, pins)?.name, current?.kind === 'subway' ? current.station : undefined]) {
      if (name) wanted.set(`subway|${name}`, () => askTrains(name))
    }
    for (const ars of [pickStop(world, pins)?.ars, current?.kind === 'bus' ? current.stop.ars : undefined]) {
      if (ars) wanted.set(`bus|${ars}`, () => askBuses(ars))
    }
    for (const [key, load] of wanted) if (shouldAsk(Date.now(), asked.get(key), touchedAt, tapped)) void load()
  }

  function render(tapped = false) {
    const time = Date.now()
    if (!isPaused(time, touchedAt) && time - locatedAt >= RELOCATE_MS) void locate()
    poll(tapped)
    const now = view()
    glasses?.show(now)
    phone.render(world, pins, now)
  }

  const phone = createPhone({
    choose(next) {
      pins = next
      page = ''
      touchedAt = Date.now()
      void bridge.setLocalStorage(STORAGE_KEY, JSON.stringify(next)).then((ok) => phone.saved(ok !== false), () => phone.saved(false))
      render(true)
    },
    getPins: () => pins,
  })
  const accept = createInputFilter()
  bridge.onEvenHubEvent((event) => {
    const now = Date.now()
    const action = actionOf(event)
    if (!action || !accept(action, now)) return
    touchedAt = now
    if (action === 'next' || action === 'prev') {
      const pages = pagesOf(world, pins)
      const at = pageAt(pages, page)
      if (pages.length) page = pages[(at + (action === 'next' ? 1 : pages.length - 1)) % pages.length].key
    }
    if (action === 'exit') void bridge.shutDownPageContainer(1)
    if (action === 'refresh') { glasses?.invalidate(); page = '' }
    if (action === 'tap' || action === 'refresh') void locate()
    render(action === 'tap' || action === 'refresh')
  })

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) void locate()
    render(!document.hidden)
  })
  // SDK 0.0.16은 전역 타이머를 바꾸므로 하나만 켜고 취소하지 않는다.
  setInterval(() => render(), 1000)
  void locate()
  render()

  try {
    // 그림을 보낼 수 없으면 두 칸짜리 글 화면으로 돌아간다.
    glasses = await createScene<CommuteView>(bridge, view(), (v, noPics) => (noPics && v.plain ? v.plain : toLayout(v, noPics)))
    render()
  } catch (error) {
    console.error('안경 화면을 만들지 못함', error)
  }
}

start().catch((error) => {
  console.error(error)
  document.getElementById('loading')!.textContent = '앱을 열지 못했습니다. Even 앱에서 다시 열어 주세요.'
})
