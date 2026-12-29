import { waitForEvenAppBridge } from '@evenrealities/even_hub_sdk'
import { createLink } from '../shared/link.ts'
import type { Deck, State } from '../shared/protocol.ts'
import { createGlasses } from './glasses.ts'
import { type Action, actionOf, createInputFilter } from './input.ts'
import { type Board, glassesView, slideBar, timeText, turnNote } from './view.ts'

const $ = (id: string) => document.getElementById(id)!
const setText = (id: string, text: string) => { if ($(id).textContent !== text) $(id).textContent = text }

async function start() {
  const bridge = await waitForEvenAppBridge()
  let deck: Deck | null | undefined
  let endAt: number | null = null
  let page = 0
  /** 노트북 시각 - 폰 시각. 늦게 온 메시지일수록 작게 나오므로 가장 큰 값을 쓴다 */
  let offset = -Infinity
  let state: Board['link'] = 'connecting'
  let glasses: Awaited<ReturnType<typeof createGlasses>> | undefined

  const board = (): Board => ({ link: state, deck, leftMs: endAt === null ? null : endAt - Date.now() })

  function render() {
    const b = board()
    glasses?.show({ ...glassesView(b, page), bar: slideBar(b) })
    setText('status', b.link === 'online' ? (b.deck ? '노트북에 연결됨' : '노트북에 연결됨. 노트북에서 PDF를 열거나 슬라이드 쇼를 시작하세요.')
      : '노트북에 연결하는 중입니다. 계속 안 되면 노트북의 강사 화면에서 QR을 다시 찍으세요.')
    $('deck').hidden = !b.deck
    if (!b.deck) return
    setText('place', `${b.deck.index} / ${b.deck.total}`)
    setText('time', b.leftMs === null ? '' : timeText(b.leftMs))
    setText('title', b.deck.title)
    setText('note', b.deck.note || '이 슬라이드에는 노트가 없습니다.')
    setText('next', b.deck.last ? '마지막 슬라이드입니다.' : b.deck.nextTitle && `다음: ${b.deck.nextTitle}`)
  }

  const link = createLink({
    // 이 앱은 노트북이 /t/<비밀 값>/ 아래에서 내보낸다. 같은 자리의 ws로 잇는다.
    open: () => {
      offset = -Infinity
      return new WebSocket(new URL('ws', location.href.replace(/^http/, 'ws')))
    },
    onState(next) {
      state = next
      render()
    },
    onMessage(m: State) {
      const now = Date.now()
      offset = Math.max(offset, m.now - now)
      if (m.deck?.index !== deck?.index || m.deck?.note !== deck?.note) page = 0
      deck = m.deck
      endAt = m.leftMs === null ? null : now + m.leftMs
      render()
    },
  })

  function act(action: Action) {
    if (action === 'exit') return void bridge.shutDownPageContainer(1)
    if (action === 'refresh') {
      glasses?.invalidate()
      link.wake()
    } else if (action === 'tap') page = turnNote(deck, page)
    // 끊겨 있으면 버린다. 안경에는 이미 '연결 끊김'이 떠 있다.
    else link.send({ type: 'go', dir: action, at: Date.now() + offset })
    render()
  }

  const accept = createInputFilter()
  bridge.onEvenHubEvent((event) => {
    const action = actionOf(event)
    if (action && accept(action, Date.now())) act(action)
  })

  document.addEventListener('visibilitychange', () => { if (!document.hidden) link.wake() })
  // SDK 0.0.16은 전역 타이머를 바꾸고 취소가 엉킬 수 있다. 하나만 켜고 취소하지 않는다.
  setInterval(() => {
    link.tick()
    render()
  }, 1000)
  link.tick()
  $('app').hidden = false
  render()

  try {
    glasses = await createGlasses(bridge, { ...glassesView(board(), page), bar: slideBar(board()) })
    render()
  } catch (error) {
    console.error('안경 화면을 만들지 못함', error)
  }
}

start().catch((error) => {
  console.error(error)
  $('loading').textContent = '앱을 열지 못했습니다. Even 앱에서 다시 열어 주세요.'
})
