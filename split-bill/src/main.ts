import { waitForEvenAppBridge } from '@evenrealities/even_hub_sdk'
import { autoFill, type Bill, newPayment, parseBill, type Payment } from './bill.ts'
import { createFlow } from './flow.ts'
import { createGlasses } from './glasses.ts'
import { actionOf, createInputFilter } from './input.ts'
import { createPhone } from './phone.ts'
import { inTurn } from './turn.ts'
import { glassesView } from './view.ts'

const STORAGE_KEY = 'splitBill.v1'
const POLL_MS = 5000

async function start() {
  const bridge = inTurn(await waitForEvenAppBridge())
  let bill = parseBill((await bridge.getLocalStorage(STORAGE_KEY)) ?? '')
  let payments: Payment[] = []
  let server = false
  let polledAt = -Infinity
  let writes: Promise<unknown> = Promise.resolve()
  let glasses: Awaited<ReturnType<typeof createGlasses>> | undefined

  function render() {
    glasses?.show(glassesView(bill, newPayment(bill, payments, Date.now())))
    phone.render(bill, payments, server)
  }
  function commit(next: Bill) {
    if (next !== bill) {
      bill = next
      const json = JSON.stringify(next)
      const saved = writes.then(() => bridge.setLocalStorage(STORAGE_KEY, json)).then((ok) => ok !== false, () => false)
      writes = saved
      void saved.then((ok) => phone.saved(ok))
    }
    render()
  }

  /** 사람이 고친 것. 계산하는 동안 새 결제가 덮지 않게 때를 적어 둔다 */
  const edit = (next: Bill) => commit(next === bill ? bill : { ...next, touchedAt: Date.now() })
  async function poll() {
    polledAt = Date.now()
    try {
      const res = await fetch('/api/payments', { signal: AbortSignal.timeout(8000) })
      const list = (await res.json()).payments
      if (!Array.isArray(list)) throw new Error('다른 서버')
      payments = list
      server = true
    } catch { server = false }
    commit(autoFill(bill, payments, Date.now()))
  }

  const phone = createPhone(() => bill, edit)
  const accept = createInputFilter()
  const flow = createFlow()
  bridge.onEvenHubEvent((event) => {
    const now = Date.now()
    const action = actionOf(event)
    if (!action || !accept(action, now)) return
    if (action === 'refresh') { glasses?.invalidate(); void poll() }
    edit(flow(bill, action, now))
    if (action === 'exit') void writes.then(() => bridge.shutDownPageContainer(1))
  })

  document.addEventListener('visibilitychange', render)
  // 실패한 안경 갱신을 다시 보낸다. SDK 0.0.16은 전역 타이머를 바꾸므로 하나만 켜고 취소하지 않는다.
  setInterval(() => { if (Date.now() - polledAt >= POLL_MS) void poll(); render() }, 1000)
  render()
  void poll()

  try {
    glasses = await createGlasses(bridge, glassesView(bill))
    render()
  } catch (error) {
    console.error('안경 화면을 만들지 못함', error)
  }
}

start().catch((error) => {
  console.error(error)
  document.getElementById('loading')!.textContent = '앱을 열지 못했습니다. Even 앱에서 다시 열어 주세요.'
})
