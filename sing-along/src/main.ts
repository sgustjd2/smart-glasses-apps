import { waitForEvenAppBridge } from '@evenrealities/even_hub_sdk'
import { type Card, cardsOf } from './cards.ts'
import { createFlow, follow, type Place, settle, START, titleOf } from './flow.ts'
import { createGlasses } from './glasses.ts'
import { actionOf, createInputFilter } from './input.ts'
import { createPhone } from './phone.ts'
import { type AppState, parseState, readSong, type Song } from './songs.ts'
import { glassesView } from './view.ts'

const STORAGE_KEY = 'sing-along.v1'
/** 소절을 넘길 때가 됐는지 보는 간격 */
const TICK_MS = 100

async function start() {
  const bridge = await waitForEvenAppBridge()
  // 읽기에 실패하면 여기서 멈춘다. 빈 상태로 열면 저장된 가사를 덮어쓸 수 있다.
  let state = parseState((await bridge.getLocalStorage(STORAGE_KEY)) ?? '')
  let place: Place = settle(START, [], state.songs)
  let writes: Promise<unknown> = Promise.resolve()
  let glasses: Awaited<ReturnType<typeof createGlasses>> | undefined

  const made = new WeakMap<Song, Card[]>()
  function cards(): Card[] {
    const song = state.songs.find((x) => x.id === place.song)
    if (!song) return []
    if (!made.has(song)) made.set(song, cardsOf(readSong(song)))
    return made.get(song)!
  }
  const view = () => glassesView(state.songs, place, cards())

  function tick() {
    place = follow(place, cards(), Date.now())
    const now = view()
    glasses?.show(now)
    phone.now(now)
  }
  function render() {
    tick()
    phone.render(state, place.song)
  }

  function commit(next: AppState): Promise<boolean> {
    place = settle(place, state.songs, next.songs)
    state = next
    const json = JSON.stringify(next)
    const saved = writes.then(() => bridge.setLocalStorage(STORAGE_KEY, json)).then((ok) => ok !== false, () => false)
    writes = saved
    void saved.then((ok) => phone.saved(ok))
    render()
    return saved
  }

  const phone = createPhone({
    getState: () => state,
    commit,
    choose(id) { place = titleOf(id); render() },
  })
  const accept = createInputFilter()
  const flow = createFlow()
  bridge.onEvenHubEvent((event) => {
    const now = Date.now()
    const action = actionOf(event)
    if (!action || !accept(action, now)) return
    const step = flow(place, action, state.songs.map((x) => x.id), cards(), now)
    place = step.place
    if (step.exit) void writes.then(() => bridge.shutDownPageContainer(1))
    if (action === 'refresh') glasses?.invalidate()
    render()
  })

  document.addEventListener('visibilitychange', render)
  // SDK 0.0.16은 전역 타이머를 바꾸므로 하나만 켜고 취소하지 않는다.
  setInterval(tick, TICK_MS)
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
