// 안경 화면. 읽기 쉽게 줄마다 상자를 따로 두어 띄운다. 상자를 한 번만 만들고, 그 뒤에는 바뀐 글만 제자리에서 갱신한다.
import {
  CreateStartUpPageContainer, type EvenAppBridge, RebuildPageContainer, StartUpPageCreateResult,
  TextContainerProperty, TextContainerUpgrade,
} from '@evenrealities/even_hub_sdk'
import { BOX_PADDING, boxHeight, BODY_LINES, BRIGHT, DIM, ROW_PITCH, ROW_X, SCREEN_HEIGHT, SCREEN_WIDTH } from './device.ts'
import type { GlassesView } from './view.ts'

type Slot = { content: string; textColor: number; y: number; height: number }
const RETRY_MS = 1000
const FLASH_MS = 1500
/** 아래에서부터 쌓는다 */
const rowY = (row: number) => SCREEN_HEIGHT - boxHeight(1) - 27 - (BODY_LINES - row) * ROW_PITCH

/** 첫 상자는 제목이고, 알릴 것(hint)이 있으면 제목 대신 띄운다. 그 아래는 본문 한 줄씩이다 */
export function slots(v: GlassesView): Slot[] {
  const title = { content: v.hint.trim() ? v.hint : v.status || ' ', textColor: v.hintBright ? BRIGHT : DIM, y: rowY(0), height: boxHeight(1) }
  // 긴 글은 나누지 않고 한 상자에서 여러 줄로 넘긴다.
  if (v.paragraph) return [title, { content: v.body || ' ', textColor: BRIGHT, y: rowY(1), height: boxHeight(BODY_LINES + 1) }]
  const lines = v.body.split('\n')
  return [title, ...Array.from({ length: BODY_LINES }, (_, i) => ({ content: lines[i] || ' ', textColor: v.focus === undefined || v.focus === i ? BRIGHT : DIM, y: rowY(i + 1), height: boxHeight(1) }))]
}

const same = (a: Slot, b: Slot) => a.content === b.content && a.textColor === b.textColor
const unchanged = (a: Slot[], b: Slot[]) => a.length === b.length && a.every((slot, i) => same(slot, b[i]))

const pageOf = (list: Slot[]) => ({
  containerTotalNum: list.length,
  textObject: list.map(({ content, textColor, y, height }, i) => new TextContainerProperty({
    containerID: i + 1, containerName: `row${i}`, xPosition: ROW_X, yPosition: y, width: SCREEN_WIDTH - ROW_X * 2, height, paddingLength: BOX_PADDING,
    content, textColor, isEventCapture: i ? 0 : 1,
  })),
})

export async function createGlasses(bridge: EvenAppBridge, view: GlassesView) {
  let wanted = slots(view)
  let shown: Slot[] | null = wanted
  let sending = false
  let failedAt = -Infinity
  let flashed: { text: string; until: number } | null = null

  const result = await bridge.createStartUpPageContainer(new CreateStartUpPageContainer(pageOf(wanted)))
  // WebView만 다시 열리면 안경에 페이지가 이미 있어 생성이 거절될 수 있다. 그때는 다음 갱신에서 다시 만든다.
  if (result !== StartUpPageCreateResult.success) shown = null

  async function flush() {
    if (sending) return
    sending = true
    try {
      while (shown !== wanted) {
        const next = wanted
        if (!shown || shown.length !== next.length) {
          if (!(await bridge.rebuildPageContainer(new RebuildPageContainer(pageOf(next))))) break
        } else {
          let ok = true
          for (const [i, { content, textColor }] of next.entries()) {
            if (same(next[i], shown[i])) continue
            if (!(ok = !!(await bridge.textContainerUpgrade(new TextContainerUpgrade({ containerID: i + 1, containerName: `row${i}`, content, textColor }))))) break
          }
          if (!ok) break
        }
        shown = next
      }
    } catch (error) {
      console.error('안경 화면 갱신 실패', error)
    } finally {
      sending = false
      if (shown !== wanted) failedAt = Date.now()
    }
  }

  return {
    /** 제목 자리에 잠깐 알린다 */
    flash(text: string) { flashed = { text, until: Date.now() + FLASH_MS } },
    /** 자주 불러도 된다. 실패한 갱신은 1초 뒤에 다시 보낸다 */
    show(view: GlassesView) {
      const next = slots(flashed && Date.now() < flashed.until ? { ...view, hint: flashed.text, hintBright: true } : view)
      const changed = !unchanged(next, wanted)
      if (changed) wanted = next
      if (changed || (shown !== wanted && Date.now() - failedAt >= RETRY_MS)) void flush()
    },
    /** 다른 화면에 가려졌다 돌아왔을 때 같은 내용도 다시 보낸다 */
    invalidate() {
      shown = null
      failedAt = -Infinity
    },
  }
}
