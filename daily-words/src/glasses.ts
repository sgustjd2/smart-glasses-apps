// 안경 화면. 읽기 쉽게 줄마다 상자를 따로 두어 띄운다. 상자를 한 번만 만들고, 그 뒤에는 바뀐 글만 제자리에서 갱신한다.
import {
  CreateStartUpPageContainer, type EvenAppBridge, RebuildPageContainer, StartUpPageCreateResult,
  TextContainerProperty, TextContainerUpgrade,
} from '@evenrealities/even_hub_sdk'
import { bigBoxes, createBigs } from './big.ts'
import { BIG_HEIGHT, BIG_LINES, BOX_PADDING, boxHeight, BODY_LINES, BRIGHT, DIM, ROW_PITCH, ROW_X, SCREEN_HEIGHT, SCREEN_WIDTH } from './device.ts'
import type { GlassesView } from './view.ts'

type Slot = { content: string; textColor: number; y: number; framed?: boolean }
const RETRY_MS = 1000
const FLASH_MS = 1500
const BAR_Y = 36
/** 맨 아래 줄의 위치 */
const LAST_Y = SCREEN_HEIGHT - boxHeight(1) - 27
/** 큰 글자는 아래 줄들 위에 둔다. 아래 줄이 없으면 둘째 줄 자리에 둔다 */
const BIG_Y = BIG_LINES ? LAST_Y - (BIG_LINES - 1) * ROW_PITCH - 8 - BIG_HEIGHT : LAST_Y - (BODY_LINES - 1) * ROW_PITCH

/** 첫 상자는 제목이고, 알릴 것(hint)이 있으면 제목 대신 띄운다. 그 아래는 본문 한 줄씩이다 */
export function slots(v: GlassesView): Slot[] {
  const count = v.big ? BIG_LINES : BODY_LINES
  const firstY = LAST_Y - (count - 1) * ROW_PITCH
  const titleY = v.big ? BIG_Y - 8 - boxHeight(1) : firstY - ROW_PITCH
  const title = { content: v.hint.trim() ? v.hint : v.status || ' ', textColor: v.hintBright ? BRIGHT : DIM, y: titleY }
  const lines = v.body.split('\n')
  // 큰 글자 아래의 줄은 밝게 볼 줄이 따로 없으면 어둡다.
  const colorOf = (i: number) => (v.focus === undefined ? (v.big ? DIM : BRIGHT) : v.focus === i ? BRIGHT : DIM)
  // 뜻(첫 줄)은 테두리 카드에 담는다. 진행 막대는 맨 뒤 상자다.
  const rows = Array.from({ length: count }, (_, i) => ({ content: lines[i] || ' ', textColor: colorOf(i), y: firstY + i * ROW_PITCH, framed: !!v.frame && i === 0 }))
  return [title, ...rows, { content: v.bar || ' ', textColor: DIM, y: BAR_Y }]
}

const itemsOf = (v: GlassesView) => v.big?.items ?? []
/** 이 값이 바뀌면 페이지를 다시 만든다. 다른 것의 큰 글자가 새 글 옆에 남지 않게 한다 */
const pageKey = (v: GlassesView) => `${v.big ? `${v.big.of}|${v.big.items.length}` : ''}|${v.frame ? 'card' : ''}`
const sameSlot = (a: Slot, b: Slot) => a.content === b.content && a.textColor === b.textColor
const same = (a: GlassesView, b: GlassesView) =>
  pageKey(a) === pageKey(b) && JSON.stringify([slots(a), a.big]) === JSON.stringify([slots(b), b.big])

function pageOf(v: GlassesView) {
  const list = slots(v)
  const images = itemsOf(v).length
  return {
    containerTotalNum: list.length + images,
    ...(images ? { imageObject: bigBoxes(images, BIG_Y, BIG_HEIGHT) } : null),
    textObject: list.map(({ content, textColor, y, framed }, i) => new TextContainerProperty({
      containerID: i + 1, containerName: `row${i}`, xPosition: ROW_X, width: SCREEN_WIDTH - ROW_X * 2,
      ...(framed ? { yPosition: y - 3, height: boxHeight(1) + 6, paddingLength: 6, borderWidth: 1, borderColor: 8, borderRadius: 8 } : { yPosition: y, height: boxHeight(1), paddingLength: BOX_PADDING }),
      content, textColor, isEventCapture: i ? 0 : 1,
    })),
  }
}

export async function createGlasses(bridge: EvenAppBridge, view: GlassesView) {
  const bigs = createBigs(bridge, BIG_HEIGHT)
  /** 큰 글자를 쓸 때와 못 쓸 때의 글을 고른다 */
  const pick = (v: GlassesView): GlassesView => (!v.big ? v : bigs.off() ? { ...v, big: undefined } : { ...v, body: v.big.body, hint: v.big.hint ?? v.hint, focus: v.big.focus })
  const first = pick(view)
  let shown: GlassesView | null = first
  let wanted = first
  let sending = false
  let failedAt = -Infinity
  let flashed: { text: string; until: number } | null = null

  const result = await bridge.createStartUpPageContainer(new CreateStartUpPageContainer(pageOf(first)))
  // WebView만 다시 열리면 안경에 페이지가 이미 있어 생성이 거절될 수 있다. 그때는 다음 갱신에서 다시 만든다.
  if (result !== StartUpPageCreateResult.success) shown = null

  async function flush() {
    if (sending) return
    sending = true
    try {
      while (shown !== wanted || bigs.pending(itemsOf(wanted))) {
        const v = wanted
        if (!shown || pageKey(shown) !== pageKey(v)) {
          bigs.cleared()
          if (!(await bridge.rebuildPageContainer(new RebuildPageContainer(pageOf(v))))) { shown = null; break }
        } else {
          // 눌러서 바뀐 것이 먼저 보이게 밝은 글부터 보낸다.
          const before = slots(shown)
          const changed = slots(v).map((slot, i) => ({ ...slot, i })).filter((slot) => !sameSlot(slot, before[slot.i])).sort((x, y) => y.textColor - x.textColor)
          let ok = true
          for (const { i, content, textColor } of changed) {
            if (!(ok = !!(await bridge.textContainerUpgrade(new TextContainerUpgrade({ containerID: i + 1, containerName: `row${i}`, content, textColor }))))) break
          }
          if (!ok) break
        }
        shown = v
        if (!(await bigs.send(itemsOf(v), () => wanted !== v))) break
      }
    } catch (error) {
      console.error('안경 화면 갱신 실패', error)
    } finally {
      sending = false
      if (shown !== wanted || bigs.pending(itemsOf(wanted))) failedAt = Date.now()
    }
  }

  return {
    /** 안내 자리에 잠깐 알린다 */
    flash(text: string) { flashed = { text, until: Date.now() + FLASH_MS } },
    /** 자주 불러도 된다. 실패한 갱신은 1초 뒤에 다시 보낸다 */
    show(next: GlassesView) {
      const picked = pick(next)
      const v = flashed && Date.now() < flashed.until ? { ...picked, hint: flashed.text, hintBright: true } : picked
      const changed = !same(v, wanted)
      if (changed) wanted = v
      if (changed || ((shown !== wanted || bigs.pending(itemsOf(wanted))) && Date.now() - failedAt >= RETRY_MS)) void flush()
    },
    /** 다른 화면에 가려졌다 돌아왔을 때 같은 내용도 다시 보낸다 */
    invalidate() {
      shown = null
      bigs.retry()
      failedAt = -Infinity
    },
  }
}
