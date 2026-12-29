import { waitForEvenAppBridge } from '@evenrealities/even_hub_sdk'
import { createLink, type Link } from '../shared/link.ts'
import { type HostCommand, type HostMessage, isToken, type OpenedRoom, parseCode, protocolsWith } from '../shared/protocol.ts'
import { createGlasses } from './glasses.ts'
import { type Action, actionOf, createInputFilter } from './input.ts'
import { createStepper, HOME, type Nav, settle } from './nav.ts'
import { createPhone } from './phone.ts'
import { SERVER_URL } from './server-url.ts'
import { inTurn } from './turn.ts'
import { type Board, glassesView } from './view.ts'

const STORAGE_KEY = 'lectureFeedback.v1'
const noRoom = (): Board => ({ code: null, link: 'connecting', counts: null, questions: [] })

function parseSaved(raw: string): OpenedRoom | null {
  try {
    const v = JSON.parse(raw)
    return parseCode(v.code) === v.code && isToken(v.hostKey) && v.expiresAt > Date.now() ? v : null
  } catch {
    return null
  }
}

async function start() {
  // 그림을 보내는 동안 저장을 함께 부르지 않는다.
  const bridge = inTurn(await waitForEvenAppBridge())
  let room: OpenedRoom | null = null
  let link: Link | null = null
  let board = noRoom()
  let nav: Nav = HOME
  let opening = false
  let problem = ''
  let glasses: Awaited<ReturnType<typeof createGlasses>> | undefined

  const phone = createPhone({ open: () => void open(), send: (command) => void send(command) })

  function renderPhone() {
    phone.render(board, { opening, problem, expiresAt: room?.expiresAt ?? 0 })
  }
  function renderGlasses() {
    nav = settle(nav, board.questions, board.link === 'online', Date.now())
    glasses?.show(glassesView(board, nav))
  }

  async function save(value: string): Promise<boolean> {
    try {
      return (await bridge.setLocalStorage(STORAGE_KEY, value)) !== false
    } catch {
      return false
    }
  }

  function leave() {
    link?.stop()
    room = link = null
    nav = HOME
    board = { ...noRoom(), code: board.code, link: 'ended' }
    void save('')
  }

  function enter(next: OpenedRoom) {
    room = next
    nav = HOME
    board = { ...noRoom(), code: next.code }
    link = createLink({
      open: () => new WebSocket(
        `${SERVER_URL.replace(/^http/, 'ws')}/api/rooms/${next.code}/host`, protocolsWith(next.hostKey),
      ),
      onState(state) {
        if (state === 'ended') leave()
        else board = { ...board, link: state }
        renderPhone()
      },
      // 안경은 여기서 바로 고치지 않는다. 아래 1초 타이머가 모아서 한 번에 고친다.
      onMessage(m: HostMessage) {
        if (m.type === 'counts') board = { ...board, counts: { ok: m.ok, hard: m.hard, round: m.round } }
        if (m.type === 'questions') board = { ...board, questions: m.questions }
        renderPhone()
      },
    })
    link.tick()
  }

  async function open() {
    if (opening || room) return
    opening = true
    problem = ''
    renderPhone()
    try {
      const res = await fetch(`${SERVER_URL}/api/rooms`, { method: 'POST' })
      if (res.ok) {
        const opened = (await res.json()) as OpenedRoom
        if (!(await save(JSON.stringify(opened)))) {
          problem = '이 폰에 저장하지 못했습니다. 앱을 닫으면 이 강의방으로 돌아올 수 없습니다.'
        }
        enter(opened)
      } else {
        problem = res.status === 429 ? '강의방을 너무 자주 열었습니다. 1분 뒤에 다시 눌러 주세요.'
          : '강의방을 열지 못했습니다. 잠시 뒤 다시 눌러 주세요.'
      }
    } catch {
      problem = '서버에 연결하지 못했습니다. 와이파이나 인터넷 연결을 확인하고 다시 눌러 주세요.'
    }
    opening = false
    renderPhone()
    renderGlasses()
  }

  function send(command: HostCommand): boolean {
    const sent = link?.send(command) ?? false
    // 서버 답을 기다리지 않고 안경에서 바로 다음 질문으로 넘어가게 한다. 실패했으면 다시 이어질 때 되돌아온다.
    if (sent && command.type === 'done') {
      board = { ...board, questions: board.questions.map((q) => (q.id === command.id ? { ...q, done: command.value } : q)) }
      renderPhone()
    }
    return sent
  }

  const accept = createInputFilter()
  const step = createStepper()

  function act(action: Action, now: number) {
    if (action === 'refresh') {
      glasses?.invalidate()
      link?.wake()
    }
    const next = step(nav, action, board.questions, board.link === 'online', now)
    if (next.exit) return void bridge.shutDownPageContainer(1)
    if (next.done === undefined || send({ type: 'done', id: next.done, value: true })) nav = next.nav
    renderGlasses()
  }

  bridge.onEvenHubEvent((event) => {
    const now = Date.now()
    const action = actionOf(event)
    if (action && accept(action, now)) act(action, now)
  })

  const saved = parseSaved((await bridge.getLocalStorage(STORAGE_KEY).catch(() => '')) ?? '')
  if (saved) enter(saved)
  renderPhone()

  document.addEventListener('visibilitychange', () => { if (!document.hidden) link?.wake() })
  addEventListener('online', () => link?.wake())
  // SDK 0.0.16은 전역 타이머를 바꾸고 취소가 엉킬 수 있다. 하나만 켜고 취소하지 않는다.
  setInterval(() => {
    if (room && Date.now() >= room.expiresAt) {
      leave()
      renderPhone()
    }
    link?.tick()
    renderGlasses()
  }, 1000)

  try {
    glasses = await createGlasses(bridge, glassesView(board, nav))
    renderGlasses()
  } catch (error) {
    console.error('안경 화면을 만들지 못함', error)
  }
}

start().catch((error) => {
  console.error(error)
  document.getElementById('loading')!.textContent = '앱을 열지 못했습니다. Even 앱에서 다시 열어 주세요.'
})
