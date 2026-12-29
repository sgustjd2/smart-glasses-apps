import { waitForEvenAppBridge } from '@evenrealities/even_hub_sdk'
import { actionOf, createInputFilter } from '../../subway-arrival/src/input.ts'
import { createScene } from '../../subway-arrival/src/scene.ts'
import { inTurn } from '../../subway-arrival/src/turn.ts'
import { parseGame } from './game.ts'
import { createPhone } from './phone.ts'
import { createPlay } from './play.ts'
import { glassesView, type View } from './view.ts'

const STORAGE_KEY = 'cave-light.v1'

async function start() {
  const bridge = inTurn(await waitForEvenAppBridge())
  let saved = null
  try { saved = parseGame((await bridge.getLocalStorage(STORAGE_KEY)) ?? '') } catch { /* 처음부터 */ }
  let glasses: Awaited<ReturnType<typeof createScene<View>>> | undefined

  const play = createPlay({
    random: Math.random,
    now: Date.now,
    changed: (game) => {
      void bridge.setLocalStorage(STORAGE_KEY, JSON.stringify(game)).then((ok) => phone.saved(ok !== false), () => phone.saved(false))
      render()
    },
  }, saved)
  const view = () => glassesView(play.game, play.hidden())
  function render() {
    glasses?.show(view())
    phone.render(play.game)
  }

  const phone = createPhone({ start: () => play.restart(), choose: (pick) => play.choose(pick) })
  const accept = createInputFilter()
  bridge.onEvenHubEvent((event) => {
    const action = actionOf(event)
    if (!action || !accept(action, Date.now())) return
    if (action === 'exit') return void bridge.shutDownPageContainer(1)
    if (action === 'refresh') { glasses?.invalidate(); return render() }
    if (action === 'tap') return play.tap()
    play.swipe(action === 'next' ? 1 : 0)
  })
  // SDK 0.0.16은 전역 타이머를 바꾸므로 하나만 켜고 취소하지 않는다. 화면을 치우는 때를 본다.
  setInterval(render, 1000)
  render()

  try {
    glasses = await createScene<View>(bridge, view(), (v, noPics) => (noPics ? v.plain : v.layout))
    render()
  } catch (error) {
    console.error('안경 화면을 만들지 못함', error)
  }
}

start().catch((error) => {
  console.error(error)
  document.getElementById('loading')!.textContent = '앱을 열지 못했습니다. Even 앱에서 다시 열어 주세요.'
})
