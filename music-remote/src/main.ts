import { waitForEvenAppBridge } from '@evenrealities/even_hub_sdk'
import { createGlasses } from './glasses.ts'
import { actionOf, createInputFilter } from './input.ts'
import { glassesView } from './music.ts'
import { createPhone } from './phone.ts'
import { createPlayer } from './player.ts'
import { inTurn } from './turn.ts'

const KEY = 'music-remote'

let glasses: Awaited<ReturnType<typeof createGlasses>> | undefined
const player = createPlayer(() => render())
const phone = createPhone(player)

function render() {
  const state = player.state()
  glasses?.show(glassesView(state))
  phone.render(state)
}

// 폰 화면은 안경 연결을 기다리지 않고 바로 쓸 수 있다.
render()

async function start() {
  const bridge = inTurn(await waitForEvenAppBridge())
  try {
    const saved = JSON.parse(await bridge.getLocalStorage(KEY))
    if (typeof saved?.name === 'string' && typeof saved.at === 'number') player.restore(saved)
  } catch { /* 저장한 것이 없거나 깨졌으면 처음부터 */ }
  let stored = ''
  function save() {
    const mark = player.mark()
    const json = mark ? JSON.stringify(mark) : ''
    if (!json || json === stored) return
    stored = json
    void bridge.setLocalStorage(KEY, json)
  }
  const accept = createInputFilter()
  bridge.onEvenHubEvent((event) => {
    const action = actionOf(event)
    if (!action || !accept(action, Date.now())) return
    if (action === 'exit') void bridge.shutDownPageContainer(1)
    else if (action === 'refresh') glasses?.invalidate()
    else if (action === 'tap') player.toggle()
    else if (action === 'next') player.next()
    else player.prev()
    render()
  })
  // 실패한 안경 갱신은 다시 불러야 보내진다. SDK 0.0.16은 전역 타이머를 바꾸므로 하나만 켜고 취소하지 않는다.
  setInterval(() => { render(); save() }, 1000)
  glasses = await createGlasses(bridge, glassesView(player.state()))
  render()
}

start().catch((error) => console.error('안경 화면을 만들지 못함', error))
