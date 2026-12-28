// 안경 화면. 읽기 쉽게 글마다 두 줄 상자를 따로 두어 띄운다. 상자를 한 번만 만들고, 그 뒤에는 바뀐 글만 제자리에서 갱신한다.
import {
  CreateStartUpPageContainer, type EvenAppBridge, RebuildPageContainer, StartUpPageCreateResult,
  TextContainerProperty, TextContainerUpgrade,
} from '@evenrealities/even_hub_sdk'
import { BOX_PADDING, boxHeight, BRIGHT, DIM, MESSAGE_BOXES, MESSAGE_LINES, ROW_X, SCREEN_HEIGHT, SCREEN_WIDTH } from './device.ts'
import type { GlassesView } from './view.ts'

type Slot = { content: string; textColor: number; y: number; height: number }
const GAP = 8
const RETRY_MS = 1000
const MESSAGE_PITCH = boxHeight(MESSAGE_LINES) + GAP
/** 다른 앱과 같이 마지막 상자를 화면 아래에서 27px 띄운다 */
const messageY = (i: number) => SCREEN_HEIGHT - 27 - (MESSAGE_BOXES - i) * MESSAGE_PITCH + GAP

/** 첫 상자는 방송 제목이고, 알릴 것(hint)이 있으면 제목 대신 띄운다. 그 아래는 글 하나씩이다 */
function slots(v: GlassesView): Slot[] {
  const title = { content: v.hint.trim() ? v.hint : v.status, textColor: v.hintBright ? BRIGHT : DIM, y: messageY(0) - GAP - boxHeight(1), height: boxHeight(1) }
  return [title, ...v.boxes.map((content, i) => ({ content, textColor: BRIGHT, y: messageY(i), height: boxHeight(MESSAGE_LINES) }))]
}

const sameSlot = (a: Slot, b: Slot) => a.content === b.content && a.textColor === b.textColor
const same = (a: Slot[], b: Slot[]) => a.every((slot, i) => sameSlot(slot, b[i]))

const pageOf = (list: Slot[]) => ({
  containerTotalNum: list.length,
  textObject: list.map(({ content, textColor, y, height }, i) => new TextContainerProperty({
    containerID: i + 1, containerName: `row${i}`, xPosition: ROW_X, yPosition: y, width: SCREEN_WIDTH - ROW_X * 2, height, paddingLength: BOX_PADDING,
    content, textColor, isEventCapture: i ? 0 : 1,
  })),
})

export async function createGlasses(bridge: EvenAppBridge, first: GlassesView) {
  let wanted = slots(first)
  let shown: Slot[] | null = wanted
  let sending = false
  let failedAt = -Infinity

  const result = await bridge.createStartUpPageContainer(new CreateStartUpPageContainer(pageOf(wanted)))
  // WebView만 다시 열리면 안경에 페이지가 이미 있어 생성이 거절될 수 있다. 그때는 다음 갱신에서 다시 만든다.
  if (result !== StartUpPageCreateResult.success) shown = null

  const write = ({ content, textColor }: Slot, i: number) =>
    bridge.textContainerUpgrade(new TextContainerUpgrade({ containerID: i + 1, containerName: `row${i}`, content, textColor }))

  async function flush() {
    if (sending) return
    sending = true
    try {
      while (shown !== wanted) {
        const next = wanted
        if (!shown) {
          if (!(await bridge.rebuildPageContainer(new RebuildPageContainer(pageOf(next))))) break
        } else {
          // 눌러서 바뀐 것이 먼저 보이게 밝은 글부터 보낸다.
          const changed = next.map((slot, i) => ({ slot, i })).filter(({ slot, i }) => !sameSlot(slot, shown![i])).sort((x, y) => y.slot.textColor - x.slot.textColor)
          let ok = true
          for (const { slot, i } of changed) if (!(ok = !!(await write(slot, i)))) break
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
    /** 자주 불러도 된다. 실패한 갱신은 1초 뒤에 다시 보낸다 */
    show(v: GlassesView) {
      const next = slots(v)
      const changed = !same(next, wanted)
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
