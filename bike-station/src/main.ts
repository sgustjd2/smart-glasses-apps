import { AppLocationAccuracy, waitForEvenAppBridge } from '@evenrealities/even_hub_sdk'
import type { Near } from './bikes.ts'
import { createGlasses } from './glasses.ts'
import { actionOf, createInputFilter } from './input.ts'
import { createPhone } from './phone.ts'
import { isPaused, shouldAsk } from './polling.ts'
import { Failed, findNear, getBikes } from './relay.ts'
import { allStations, type AppState, parseState, pickNear } from './saved.ts'
import { inTurn } from './turn.ts'
import { type Board, glassesView, move } from './view.ts'

const STORAGE_KEY = 'bikeStation.v1'
const LOCATE_MS = 8000
/** 위치를 다시 묻기까지. 걷는 동안 거리가 크게 어긋나지 않게 짧게 둔다 */
const LOCATE_GAP_MS = 15_000

async function start() {
  const bridge = inTurn(await waitForEvenAppBridge())
  // 읽기에 실패하면 여기서 멈춘다. 빈 상태로 열면 저장한 곳을 덮어쓸 수 있다.
  let state = parseState((await bridge.getLocalStorage(STORAGE_KEY)) ?? '')
  let id: string | null = state.saved[0]?.id ?? null
  let board: Board | null = null
  let error = ''
  let askedAt: number | undefined
  /** 지금 보여 줄 곳 가운데 아직 받지 않은 곳이 생겼다 */
  let missing = false
  let touchedAt = Date.now()
  /** 사람이 대여소를 고른 때 */
  let pickedAt = -Infinity
  /** 가까운 대여소. 저장하지 않는다 */
  let near: Near[] = []
  let locatedAt = -Infinity
  let locating = false
  let writes: Promise<unknown> = Promise.resolve()
  let glasses: Awaited<ReturnType<typeof createGlasses>> | undefined

  const stations = () => allStations(state, near)
  function view() {
    const now = Date.now()
    return glassesView({
      stations: stations(), id, dists: new Map(near.map((n) => [n.id, n.dist])), board, now, error,
      paused: isPaused(now, touchedAt),
      // 위치가 끝내 오지 않아도 안내가 멈춰 있지 않게 한다.
      locating: locating && now - locatedAt < LOCATE_MS + 4000,
    })
  }
  /** 보던 곳이 목록에서 빠졌으면 첫 곳으로 */
  const keepInList = () => { if (!stations().some((s) => s.id === id)) id = stations()[0]?.id ?? null }

  /** 가까운 대여소를 찾는다. follow면 보던 곳도 바꾼다. 그사이 사람이 골랐으면 그대로 둔다 */
  async function locate(follow: boolean) {
    const from = Date.now()
    if (from - locatedAt < LOCATE_GAP_MS) return
    locatedAt = from
    locating = true
    // 위치를 모르면 저장한 곳만 쓴다.
    const at = await bridge.getAppLocation({ accuracy: AppLocationAccuracy.High, timeoutMs: LOCATE_MS }).catch(() => null)
    if (at) {
      try {
        const found = await findNear(at.latitude, at.longitude)
        if (locatedAt !== from) return
        near = found.stations
        error = ''
        const when = Date.now() - found.age
        // 가까운 곳의 수가 함께 오므로 바로 보여 준다.
        if (!board || when >= board.at) board = { at: when, counts: new Map([...(board?.counts ?? []), ...near.map((n) => [n.id, n.bikes] as const)]) }
        if ((follow && pickedAt <= from) || !id) id = pickNear(state, near) ?? id
        keepInList()
        missing = stations().some((s) => !board?.counts.has(s.id))
      } catch (e) {
        if (locatedAt !== from) return
        // 서울 밖이라는 답은 오류가 아니다. 키나 서버 문제는 알려야 처음 쓰는 사람이 고칠 수 있다.
        error = e instanceof Failed && e.code !== 'bad' ? e.message : ''
      }
    }
    if (locatedAt === from) locating = false
    render()
  }

  async function ask() {
    const from = Date.now()
    askedAt = from
    missing = false
    try {
      const wanted = stations().map((s) => s.id)
      const { stations: rows, age } = await getBikes(wanted)
      // 먼저 보낸 요청이 늦게 오면 새 정보를 덮어쓰지 않는다.
      if (askedAt !== from) return
      const found = new Map(rows.map((r) => [r.id, r.bikes]))
      // 요청하는 동안 늘어난 가까운 곳의 수는 남긴다.
      board = { at: Date.now() - age, counts: new Map([...(board?.counts ?? []), ...wanted.map((w) => [w, found.get(w) ?? null] as const)]) }
      error = ''
    } catch (e) {
      if (askedAt === from) error = (e as Error).message
    }
    render()
  }
  function render(tapped = false) {
    // 화면이 가려져 있으면 받지 않는다.
    const due = missing || shouldAsk(Date.now(), askedAt, touchedAt, tapped)
    if (stations().length && !document.hidden && due) void ask()
    const now = view()
    glasses?.show(now)
    phone.render(state, near, id, board, now)
  }

  function commit(next: AppState): Promise<boolean> {
    state = next
    keepInList()
    touchedAt = pickedAt = Date.now()
    missing = stations().some((s) => !board?.counts.has(s.id))
    const json = JSON.stringify(next)
    const saved = writes.then(() => bridge.setLocalStorage(STORAGE_KEY, json)).then((ok) => ok !== false, () => false)
    writes = saved
    void saved.then((ok) => phone.saved(ok))
    render()
    return saved
  }

  const phone = createPhone({
    commit,
    getState: () => state,
    choose(next) { id = next; touchedAt = pickedAt = Date.now(); render(true) },
  })
  const accept = createInputFilter()
  bridge.onEvenHubEvent((event) => {
    const now = Date.now()
    const action = actionOf(event)
    if (!action || !accept(action, now)) return
    touchedAt = now
    if (action === 'next' || action === 'prev') {
      pickedAt = now
      id = move(stations(), id, action === 'next' ? 1 : -1)
    }
    if (action === 'exit') void writes.then(() => bridge.shutDownPageContainer(1))
    if (action === 'refresh') glasses?.invalidate()
    if (action === 'tap') void locate(false)
    if (action === 'refresh') void locate(true)
    render(action === 'tap' || action === 'refresh')
  })

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) void locate(true)
    render(!document.hidden)
  })
  // SDK 0.0.16은 전역 타이머를 바꾸므로 하나만 켜고 취소하지 않는다.
  setInterval(() => render(), 1000)
  void locate(true)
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
