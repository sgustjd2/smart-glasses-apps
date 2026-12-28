import { waitForEvenAppBridge } from '@evenrealities/even_hub_sdk'
import { createGlasses } from './glasses.ts'
import { actionOf, createInputFilter } from './input.ts'
import { createPage } from './page.ts'
import type { Board } from './types.ts'
import { follow, glassesView, LATEST, move } from './view.ts'

let board: Board | null = null
let offline = false
let place = LATEST
let asking = false
let glasses: Awaited<ReturnType<typeof createGlasses>> | undefined

const view = () => glassesView(board, place, offline)
function render() {
  glasses?.show(view())
  page.render(board, offline)
}

async function load() {
  if (asking || document.hidden && !glasses) return
  asking = true
  try {
    const response = await fetch('/api/jobs', { signal: AbortSignal.timeout(10_000) })
    if (!response.ok) throw new Error(String(response.status))
    const next = (await response.json()) as Board
    place = follow(board, next, place)
    board = next
    offline = false
  } catch { offline = true }
  asking = false
  render()
}

const page = createPage(async (agent, question) => {
  try {
    const response = await fetch('/api/jobs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ agent, question }), signal: AbortSignal.timeout(10_000) })
    if (response.status === 429) return (await response.json()).message as string
    if (!response.ok) throw new Error(String(response.status))
  } catch { return '보내지 못했습니다. 컴퓨터의 서버가 켜져 있는지 확인하세요.' }
  place = LATEST
  void load()
  return ''
})

/** 안경은 Even 앱 안에서만 붙는다. SDK는 일반 브라우저에서도 준비됐다고 하므로 앱의 통로가 있는지 직접 본다 */
async function connectGlasses() {
  const bridge = await waitForEvenAppBridge()
  if (!('flutter_inappwebview' in window)) return
  const accept = createInputFilter()
  bridge.onEvenHubEvent((event) => {
    const action = actionOf(event)
    if (!action || !accept(action, Date.now())) return
    if (action === 'exit') void bridge.shutDownPageContainer(1)
    else if (action === 'refresh') glasses?.invalidate()
    else place = move(board, place, action)
    render()
  })
  glasses = await createGlasses(bridge, view())
  page.showGlassesHelp()
  render()
}

connectGlasses().catch((error) => console.error('안경 화면을 만들지 못함', error))
// SDK 0.0.16은 전역 타이머를 바꾸므로 하나만 켜고 취소하지 않는다.
setInterval(() => void load(), 2000)
void load()
