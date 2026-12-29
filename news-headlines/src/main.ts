import { waitForEvenAppBridge } from '@evenrealities/even_hub_sdk'
import { createGlasses } from './glasses.ts'
import { actionOf, createInputFilter } from './input.ts'
import { glassesView, move, type News } from './news.ts'
import { createPhone } from './phone.ts'
import { inTurn } from './turn.ts'

const POLL_MS = 5 * 60_000
const TAP_GAP_MS = 10_000
/** 조작이 없으면 이만큼 지나 멈춘다 */
const IDLE_MS = 10 * 60_000

async function getNews(): Promise<News> {
  const response = await fetch('api/news', { signal: AbortSignal.timeout(30_000), cache: 'no-store' })
  if (!response.ok) throw new Error(String(response.status))
  return response.json()
}

let news: News | undefined
let id: string | null = null
let offline = false
let touchedAt = Date.now()
let asked = -Infinity
let asking = false
let glasses: Awaited<ReturnType<typeof createGlasses>> | undefined

const view = () => glassesView(news, id, Date.now(), offline ? 'offline' : Date.now() - touchedAt >= IDLE_MS ? 'paused' : '')

function load(tapped: boolean) {
  const now = Date.now()
  // 받지 못했으면 1분 뒤에 다시 해 본다.
  const every = offline || !news?.items.length ? 60_000 : POLL_MS
  const due = tapped ? now - asked >= TAP_GAP_MS : now - touchedAt < IDLE_MS && now - asked >= every
  if (asking || !due) return
  asking = true
  asked = now
  void getNews()
    .then((next) => { news = next; offline = false })
    .catch((error) => { console.error(error); offline = true })
    .finally(() => { asking = false; render() })
}

function render(tapped = false) {
  load(tapped)
  const now = view()
  glasses?.show(now)
  phone.render(news, now)
}

function touch(by: number) {
  touchedAt = Date.now()
  if (news) id = move(news.items, id, by)
}

/** 새로 받기를 고르면 첫 기사부터 다시 본다 */
function refresh() {
  touchedAt = Date.now()
  id = null
}

const phone = createPhone(() => { refresh(); render(true) })
// 폰 화면은 안경 연결을 기다리지 않고 바로 받는다.
render()

async function start() {
  const bridge = inTurn(await waitForEvenAppBridge())
  const accept = createInputFilter()
  bridge.onEvenHubEvent((event) => {
    const action = actionOf(event)
    if (!action || !accept(action, Date.now())) return
    if (action === 'exit') void bridge.shutDownPageContainer(1)
    else if (action === 'refresh') { glasses?.invalidate(); render() }
    else if (action === 'tap') { refresh(); render(true) }
    else { touch(action === 'next' ? 1 : -1); render() }
  })
  // SDK 0.0.16은 전역 타이머를 바꾸므로 하나만 켜고 취소하지 않는다.
  setInterval(() => render(), 1000)
  glasses = await createGlasses(bridge, view())
  render()
}

document.addEventListener('visibilitychange', () => render())
start().catch((error) => console.error('안경 화면을 만들지 못함', error))
