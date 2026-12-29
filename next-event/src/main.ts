import { waitForEvenAppBridge } from '@evenrealities/even_hub_sdk'
import type { Agenda } from './events.ts'
import { createGlasses } from './glasses.ts'
import { actionOf, createInputFilter } from './input.ts'
import { createPhone } from './phone.ts'
import { inTurn } from './turn.ts'
import { glassesView, press, type State } from './view.ts'

const STORAGE_KEY = 'nextEvent.v1'
const POLL_MS = 60_000
const NO_SERVER = '내 컴퓨터의 서버에 연결되지 않습니다'

let agenda: Agenda | null = null
let error = ''
let state: State = { shown: null, page: null, touched: Date.now() }
let askedAt = -Infinity
let asking: Promise<void> | null = null
let glasses: Awaited<ReturnType<typeof createGlasses>> | undefined
let remember = (_: Agenda) => {}

const view = () => glassesView(agenda, state, error, Date.now())
function render() {
  glasses?.show(view())
  phone.render(agenda, error)
}
async function load(fresh: boolean) {
  askedAt = Date.now()
  try {
    const response = await fetch(`/api/events${fresh ? '?fresh=1' : ''}`, { signal: AbortSignal.timeout(20_000) })
    if (!response.ok) throw new Error(String(response.status))
    agenda = await response.json() as Agenda
    error = ''
    remember(agenda)
  } catch {
    error = NO_SERVER
  }
}
function ask(fresh = false) {
  asking ??= load(fresh).finally(() => { asking = null; render() })
  return asking
}

// 폰 화면은 Even 앱 밖(컴퓨터의 브라우저)에서도 열려, 캘린더를 거기서 연결할 수 있다.
const phone = createPhone({ changed() { void Promise.resolve(asking).then(() => ask()) } })
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void ask(true) })
void ask()
// SDK 0.0.16은 전역 타이머를 바꾸므로 하나만 켜고 취소하지 않는다.
setInterval(() => { if (Date.now() - askedAt >= POLL_MS) void ask(); render() }, 1000)

async function startGlasses() {
  const bridge = inTurn(await waitForEvenAppBridge())
  // 서버에 닿지 않을 때 보여 줄 마지막 일정.
  try { agenda ??= JSON.parse((await bridge.getLocalStorage(STORAGE_KEY)) || 'null') } catch { /* 새로 받는다 */ }
  remember = (a) => void bridge.setLocalStorage(STORAGE_KEY, JSON.stringify(a)).catch(() => {})

  const accept = createInputFilter()
  bridge.onEvenHubEvent((event) => {
    const now = Date.now()
    const action = actionOf(event)
    if (!action || !accept(action, now)) return
    if (action === 'exit') return void bridge.shutDownPageContainer(1)
    if (action === 'refresh') {
      state = { shown: null, page: null, touched: now }
      glasses?.invalidate()
      void ask(true)
    } else {
      state = press(state, action, agenda?.events ?? [], now)
    }
    render()
  })
  state.touched = Date.now()
  glasses = await createGlasses(bridge, view())
  render()
}

startGlasses().catch((e) => console.error('안경 화면을 만들지 못함', e))
