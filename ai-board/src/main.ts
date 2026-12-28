import { waitForEvenAppBridge } from '@evenrealities/even_hub_sdk'
import { createGlasses } from './glasses.ts'
import { actionOf, createInputFilter } from './input.ts'
import { createPhone } from './phone.ts'
import { shouldAsk } from './polling.ts'
import { getJobs } from './relay.ts'
import { inTurn } from './turn.ts'
import { glassesView, initial, isStale, loaded, move, press } from './view.ts'

async function start() {
  const bridge = inTurn(await waitForEvenAppBridge())
  let board = initial
  let askedAt: number | undefined
  let touchedAt = Date.now()
  let glasses: Awaited<ReturnType<typeof createGlasses>> | undefined

  async function ask() {
    const from = Date.now()
    askedAt = from
    try {
      const jobs = await getJobs()
      // 먼저 보낸 요청이 늦게 오면 새 목록을 덮어쓰지 않는다.
      if (askedAt !== from) return
      board = loaded(board, jobs, Date.now())
    } catch (e) {
      if (askedAt !== from) return
      board = { ...board, error: (e as Error).message }
    }
    render()
  }

  function render() {
    // 화면이 가려져 있으면 스스로는 받지 않는다.
    if (!document.hidden && shouldAsk(Date.now(), askedAt, touchedAt, false)) void ask()
    const view = glassesView(board, Date.now())
    glasses?.show(view)
    phone.render(board.jobs, view)
  }

  const phone = createPhone(() => { touchedAt = Date.now(); void ask() })
  const accept = createInputFilter()
  bridge.onEvenHubEvent((event) => {
    const action = actionOf(event)
    if (!action || !accept(action, Date.now())) return
    if (action === 'exit') return void bridge.shutDownPageContainer(1)
    touchedAt = Date.now()
    if (action === 'refresh') { glasses?.invalidate(); void ask() }
    else if (action === 'tap') {
      const old = isStale(board, touchedAt)
      if ((!board.jobs || board.error || old) && shouldAsk(touchedAt, askedAt, touchedAt, true)) void ask()
      // 예전 상태일 때 누르면 새로 받기만 한다.
      if (!old) board = press(board)
    } else board = move(board, action === 'next' ? 1 : -1)
    render()
  })

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) { touchedAt = Date.now(); void ask() }
    render()
  })
  // SDK 0.0.16은 전역 타이머를 바꾸므로 하나만 켜고 취소하지 않는다.
  setInterval(render, 1000)
  render()

  try {
    glasses = await createGlasses(bridge, glassesView(board, Date.now()))
    render()
  } catch (error) {
    console.error('안경 화면을 만들지 못함', error)
  }
}

start().catch((error) => {
  console.error(error)
  document.getElementById('loading')!.textContent = '앱을 열지 못했습니다. Even 앱에서 다시 열어 주세요.'
})
