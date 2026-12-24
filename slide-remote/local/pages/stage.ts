// 발표 화면. PDF를 띄우고, 안경에서 온 넘기기를 받는다. PDF와 PPTX는 이 브라우저 밖으로 나가지 않는다.
import type { Deck, Direction, StageCommand, StageMessage } from '../../shared/protocol.ts'
import { matchPages, readPptx, type SlideText } from './notes.ts'
import { openPdf, type Pdf } from './pdf.ts'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const pdfInput = $<HTMLInputElement>('pdf')
const pptxInput = $<HTMLInputElement>('pptx')
const screen = $('screen')

let pdf: Pdf | null = null
let slides: SlideText[] | null = null
let matched: SlideText[] | null = null
let titles: string[] = []
let index = 1
let socket: WebSocket | null = null
let sent = ''

function deckNow(): Deck | null {
  if (!pdf) return null
  const titleOf = (n: number) => matched?.[n - 1]?.title || titles[n - 1] || ''
  return {
    index, total: pdf.pages, title: titleOf(index), note: matched?.[index - 1].note ?? '',
    nextTitle: titleOf(index + 1), last: index === pdf.pages,
  }
}
const tell = (message: StageMessage) => { if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message)) }
function publish() {
  const deck = deckNow()
  const text = JSON.stringify(deck)
  if (text === sent) return
  sent = text
  tell({ type: 'deck', deck })
}

// 지금 쪽과 앞뒤 쪽을 미리 그려 두어 넘길 때 기다리지 않게 한다.
let drawn = new Map<number, Promise<HTMLCanvasElement>>()
function drawing(n: number): Promise<HTMLCanvasElement> {
  let canvas = drawn.get(n)
  if (!canvas) {
    const ratio = devicePixelRatio
    canvas = pdf!.draw(n, screen.clientWidth * ratio, screen.clientHeight * ratio).then((c) => {
      // 화면 배율이 100%가 아니면 화소 수와 화면 크기가 다르다. 직접 정하지 않으면 슬라이드가 잘린다.
      c.style.width = `${c.width / ratio}px`
      c.style.height = `${c.height / ratio}px`
      return c
    })
    drawn.set(n, canvas)
  }
  return canvas
}
async function show() {
  if (!pdf || !screen.clientWidth) return
  const from = pdf
  const n = index
  const cache = drawn
  try {
    const canvas = await drawing(n)
    if (pdf !== from || index !== n || drawn !== cache) return
    if (screen.firstChild !== canvas) screen.replaceChildren(canvas)
    screen.dataset.page = `${n}`
    for (const near of [n + 1, n - 1]) if (near >= 1 && near <= from.pages) drawing(near).catch(() => {})
    for (const key of cache.keys()) if (Math.abs(key - n) > 1) cache.delete(key)
  } catch (error) {
    console.error(error)
    cache.delete(n)
    if (pdf === from && index === n) say(`${n}쪽을 그리지 못했습니다.`)
  }
}

function move(dir: Direction) {
  if (!pdf) return
  const next = index + (dir === 'next' ? 1 : -1)
  if (next < 1 || next > pdf.pages) return
  index = next
  publish()
  void show()
}

function say(text: string) { $('message').textContent = text }

function matchNotes() {
  matched = pdf && slides && matchPages(slides, pdf.pages)
  if (!pdf) return
  const count = matched?.filter((s) => s.note).length ?? 0
  say(!slides ? `${pdf.pages}쪽을 열었습니다. 노트는 없습니다.`
    : matched ? (count ? `${pdf.pages}쪽을 열었고, ${count}쪽에 노트가 있습니다.` : `${pdf.pages}쪽을 열었습니다. PPTX에 적힌 노트가 없습니다.`)
    : `PDF는 ${pdf.pages}쪽인데 PPTX는 ${slides.length}장(숨긴 슬라이드 ${slides.filter((s) => s.hidden).length}장)이라 노트를 붙이지 않았습니다. 같은 자료에서 PDF를 다시 저장하세요.`)
  publish()
}

async function readTitles(from: Pdf) {
  for (let n = 1; n <= from.pages && pdf === from; n++) {
    titles[n - 1] = await from.title(n).catch(() => '')
    if (pdf === from && (n === index || n === index + 1)) publish()
  }
}

pdfInput.addEventListener('change', async () => {
  const file = pdfInput.files?.[0]
  if (!file) return
  say('PDF를 여는 중입니다.')
  try {
    const next = await openPdf(new Uint8Array(await file.arrayBuffer()))
    pdf?.close()
    pdf = next
  } catch (error) {
    return say((error as Error).message)
  } finally {
    // 같은 파일을 고쳐서 다시 골라도 열리게 한다.
    pdfInput.value = ''
  }
  $('pdf-name').textContent = file.name
  titles = []
  index = 1
  drawn = new Map()
  $('ready').hidden = false
  matchNotes()
  void show()
  void readTitles(pdf)
})
pptxInput.addEventListener('change', async () => {
  const file = pptxInput.files?.[0]
  if (!file) return
  try {
    slides = readPptx(new Uint8Array(await file.arrayBuffer()))
    $('pptx-name').textContent = file.name
    if (pdf) matchNotes()
    else say('노트를 읽었습니다. PDF도 고르세요.')
  } catch (error) {
    say((error as Error).message)
  } finally {
    pptxInput.value = ''
  }
})

$('start').addEventListener('click', async () => {
  try {
    await screen.requestFullscreen()
    tell({ type: 'start' })
  } catch {
    say('전체 화면을 열지 못했습니다. 크롬이나 엣지에서 다시 해 보세요.')
  }
})
addEventListener('keydown', (event) => {
  // 준비 화면에서는 스페이스와 화살표를 원래 용도로 쓴다.
  if (!document.fullscreenElement) return
  if (['ArrowRight', 'ArrowDown', 'PageDown', ' '].includes(event.key)) move('next')
  else if (['ArrowLeft', 'ArrowUp', 'PageUp'].includes(event.key)) move('prev')
  else return
  event.preventDefault()
})
new ResizeObserver(() => {
  drawn = new Map()
  void show()
}).observe(screen)
// 새로 고치면 PDF를 다시 골라야 하므로 실수로 닫는 것을 막는다.
addEventListener('beforeunload', (event) => { if (pdf) event.preventDefault() })

function connect() {
  const ws = new WebSocket(`ws://${location.host}/stage`)
  socket = ws
  ws.addEventListener('open', () => {
    $('offline').hidden = true
    sent = ''
    if (pdf) publish()
  })
  ws.addEventListener('message', (event) => {
    const command = JSON.parse(event.data) as StageCommand
    if (command.type === 'go') return move(command.dir)
    pdf?.close()
    pdf = null
    publish()
    screen.replaceChildren()
    $('ready').hidden = true
    say('다른 창에서 새 발표를 열어 이 창의 발표를 닫았습니다.')
    if (document.fullscreenElement) void document.exitFullscreen()
  })
  ws.addEventListener('close', () => {
    $('offline').hidden = false
    setTimeout(connect, 1000)
  })
}
connect()
