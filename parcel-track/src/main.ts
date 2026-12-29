import { waitForEvenAppBridge } from '@evenrealities/even_hub_sdk'
import { createGlasses } from './glasses.ts'
import { actionOf, createInputFilter } from './input.ts'
import { inOrder, type Parcel } from './parcels.ts'
import { createPhone } from './phone.ts'
import { inTurn } from './turn.ts'
import { type Board, glassesView } from './view.ts'

const STORAGE_KEY = 'parcelTrack.v2'
const POLL_MS = 60_000
const TAP_GAP_MS = 3000
const NO_SERVER = '내 컴퓨터의 서버에 연결되지 않습니다'

async function start() {
  // 그림을 보내는 동안 저장을 함께 부르지 않는다.
  const bridge = inTurn(await waitForEvenAppBridge())
  // 서버에 닿지 않을 때 보여 줄 마지막 목록. 원본은 서버에 있으므로 읽지 못해도 된다.
  let board: Board | null = null
  try { board = JSON.parse((await bridge.getLocalStorage(STORAGE_KEY)) || 'null') } catch { /* 새로 받는다 */ }
  let error = ''
  let shown: string | null = null
  let askedAt = -Infinity
  let asking = false
  let glasses: Awaited<ReturnType<typeof createGlasses>> | undefined

  const parcels = (): Parcel[] => inOrder(board?.parcels ?? [])
  function view() {
    const list = parcels()
    if (!list.some((p) => p.id === shown)) shown = list[0]?.id ?? null
    return glassesView(board, list, shown, error, Date.now())
  }
  async function ask() {
    if (asking) return
    asking = true
    askedAt = Date.now()
    try {
      const response = await fetch('/api/parcels', { signal: AbortSignal.timeout(10_000) })
      if (!response.ok) throw new Error(String(response.status))
      board = { at: Date.now(), parcels: (await response.json()).parcels }
      error = ''
      void bridge.setLocalStorage(STORAGE_KEY, JSON.stringify(board)).catch(() => {})
    } catch {
      error = NO_SERVER
    }
    asking = false
    render()
  }
  function render() {
    const v = view()
    glasses?.show(v)
    phone.render(parcels(), shown, error, board?.at ?? null)
  }

  const phone = createPhone({
    choose(id) { shown = id; render() },
    async remove(id) {
      await fetch(`/api/parcels?id=${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => {})
      void ask()
    },
  })
  const accept = createInputFilter()
  bridge.onEvenHubEvent((event) => {
    const now = Date.now()
    const action = actionOf(event)
    if (!action || !accept(action, now)) return
    const list = parcels()
    if ((action === 'next' || action === 'prev') && list.length) {
      const i = list.findIndex((p) => p.id === shown)
      shown = list[(i + (action === 'next' ? 1 : list.length - 1)) % list.length].id
    }
    if (action === 'refresh') glasses?.invalidate()
    if ((action === 'tap' || action === 'refresh') && now - askedAt >= TAP_GAP_MS) void ask()
    if (action === 'exit') void bridge.shutDownPageContainer(1)
    render()
  })

  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void ask() })
  // SDK 0.0.16은 전역 타이머를 바꾸므로 하나만 켜고 취소하지 않는다.
  setInterval(() => { if (Date.now() - askedAt >= POLL_MS) void ask(); render() }, 1000)
  void ask()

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
