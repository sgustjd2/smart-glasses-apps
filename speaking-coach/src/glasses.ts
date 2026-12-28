// 안경 화면. 읽기 쉽게 줄마다 상자를 따로 두어 띄운다. 상자를 한 번만 만들고, 그 뒤에는 바뀐 글만 제자리에서 갱신한다.
import {
  CreateStartUpPageContainer, type EvenAppBridge, RebuildPageContainer, StartUpPageCreateResult,
  TextContainerProperty, TextContainerUpgrade,
} from '@evenrealities/even_hub_sdk'
import { BOX_PADDING, boxHeight, BODY_LINES, BRIGHT, DIM, ROW_PITCH, ROW_X, SCREEN_HEIGHT, SCREEN_WIDTH } from './device.ts'
import type { GlassesView } from './view.ts'

type Box = { containerID: number; containerName: string; row: number; y: number }
const RETRY_MS = 1000
/** 본문 한 줄씩 상자를 둔다. 맨 아랫줄에서 줄 간격만큼 올려 쌓는다 */
const boxes: Box[] = Array.from({ length: BODY_LINES }, (_, row) => ({
  containerID: row + 1, containerName: `row${row}`, row, y: SCREEN_HEIGHT - boxHeight(1) - 27 - (BODY_LINES - 1 - row) * ROW_PITCH,
}))

const textOf = (row: number, v: GlassesView) => v.body.split('\n')[row] || ' '
const colorOf = (row: number, v: GlassesView) => (v.focus === undefined || v.focus === row ? BRIGHT : DIM)
const sameBox = (row: number, a: GlassesView, b: GlassesView) => textOf(row, a) === textOf(row, b) && colorOf(row, a) === colorOf(row, b)

function pageOf(v: GlassesView) {
  return {
    containerTotalNum: boxes.length,
    textObject: boxes.map(({ containerID, containerName, row, y }) => new TextContainerProperty({
      containerID, containerName, xPosition: ROW_X, yPosition: y, width: SCREEN_WIDTH - ROW_X * 2, height: boxHeight(1), paddingLength: BOX_PADDING,
      content: textOf(row, v), textColor: colorOf(row, v), isEventCapture: row ? 0 : 1,
    })),
  }
}

const same = (a: GlassesView, b: GlassesView) => boxes.every(({ row }) => sameBox(row, a, b))

export async function createGlasses(bridge: EvenAppBridge, first: GlassesView) {
  let shown: GlassesView | null = first
  let wanted = first
  let sending = false
  let failedAt = -Infinity

  const result = await bridge.createStartUpPageContainer(new CreateStartUpPageContainer(pageOf(first)))
  // WebView만 다시 열리면 안경에 페이지가 이미 있어 생성이 거절될 수 있다. 그때는 다음 갱신에서 다시 만든다.
  if (result !== StartUpPageCreateResult.success) shown = null

  const write = ({ containerID, containerName, row }: Box, v: GlassesView) =>
    bridge.textContainerUpgrade(new TextContainerUpgrade({ containerID, containerName, content: textOf(row, v), textColor: colorOf(row, v) }))

  async function flush() {
    if (sending) return
    sending = true
    try {
      while (shown !== wanted) {
        const v = wanted
        if (!shown) {
          if (!(await bridge.rebuildPageContainer(new RebuildPageContainer(pageOf(v))))) break
        } else {
          const changed = boxes.filter(({ row }) => !sameBox(row, shown!, v))
          let ok = true
          for (const box of changed) if (!(ok = !!(await write(box, v)))) break
          if (!ok) break
        }
        shown = v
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
      const changed = !same(v, wanted)
      if (changed) wanted = v
      if (changed || (shown !== wanted && Date.now() - failedAt >= RETRY_MS)) void flush()
    },
    /** 다른 화면에 가려졌다 돌아왔을 때 같은 내용도 다시 보낸다 */
    invalidate() {
      shown = null
      failedAt = -Infinity
    },
  }
}
