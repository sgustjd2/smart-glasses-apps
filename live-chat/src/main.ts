import { waitForEvenAppBridge } from '@evenrealities/even_hub_sdk'
import { type Answer, EMPTY, type Log, merge, move, reveal, type State } from './chat.ts'
import { createGlasses } from './glasses.ts'
import { actionOf, createInputFilter } from './input.ts'
import { createPhone } from './phone.ts'
import { glassesView } from './view.ts'

const STORAGE_KEY = 'liveChat.v1'
const ASK_MS = 2000

async function start() {
  const bridge = await waitForEvenAppBridge()
  let who = (await bridge.getLocalStorage(STORAGE_KEY)) ?? ''
  let log: Log = EMPTY
  let state: State | null = null
  let title = ''
  let asking = false
  let askedAt = -Infinity
  /** 누르면 기다리지 않고 방송을 다시 찾는다 */
  let hurry = false
  let glasses: Awaited<ReturnType<typeof createGlasses>> | undefined

  const view = () => glassesView(who, log, state, title)
  function render() {
    const now = view()
    glasses?.show(now)
    phone.render(who, now)
  }
  async function ask() {
    if (asking || !who || Date.now() - askedAt < ASK_MS) return
    asking = true
    askedAt = Date.now()
    const from = who
    const query = new URLSearchParams({ who, id: log.id, after: String(log.all.at(-1)?.seq ?? 0), ...(hurry ? { hurry: '1' } : null) })
    hurry = false
    try {
      const response = await fetch(`/api/chat?${query}`, { signal: AbortSignal.timeout(15_000) })
      if (!response.ok) throw new Error(String(response.status))
      const answer = (await response.json()) as Answer
      if (from === who) {
        state = answer.state
        if (answer.title) title = answer.title
        if (answer.id) log = merge(log, answer)
      }
    } catch { if (from === who) state = 'offline' }
    asking = false
    render()
  }

  const phone = createPhone(async (next) => {
    who = next
    log = EMPTY
    state = null
    title = ''
    askedAt = -Infinity
    render()
    void ask()
    return bridge.setLocalStorage(STORAGE_KEY, next).then((ok) => ok !== false, () => false)
  })
  const accept = createInputFilter()
  bridge.onEvenHubEvent((event) => {
    const action = actionOf(event)
    if (!action || !accept(action, Date.now())) return
    if (action === 'exit') void bridge.shutDownPageContainer(1)
    else if (action === 'refresh') glasses?.invalidate()
    else {
      const { count } = view()
      if (count || log.end !== null) log = move(log, action, count)
      else if (action === 'tap') { hurry = true; askedAt = -Infinity }
    }
    render()
  })

  // SDK 0.0.16은 전역 타이머를 바꾸므로 하나만 켜고 취소하지 않는다.
  setInterval(() => { log = reveal(log); render(); void ask() }, 1000)
  render()
  void ask()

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
