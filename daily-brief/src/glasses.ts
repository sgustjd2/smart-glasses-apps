// 안경 화면. 상자를 한 번만 만들고, 그 뒤에는 바뀐 글만 제자리에서 갱신한다.
import {
  CreateStartUpPageContainer, type EvenAppBridge, RebuildPageContainer, StartUpPageCreateResult,
  TextContainerProperty, TextContainerUpgrade,
} from '@evenrealities/even_hub_sdk'
import { BOX_PADDING, boxHeight, BODY_LINES, BRIGHT, DIM, SCREEN_HEIGHT, SCREEN_WIDTH } from './device.ts'
import type { GlassesView } from './brief.ts'

type Box = { containerID: number; key: 'status' | 'body' | 'hint'; y: number; lines: number }
const GAP = 4
const RETRY_MS = 1000
/** 아래에서부터 쌓는다 */
const BOXES: Box[] = (() => {
  let bottom = SCREEN_HEIGHT - 4
  return ([['hint', 1], ['body', BODY_LINES], ['status', 1]] as const).map(([key, lines], i) => {
    const y = (bottom -= boxHeight(lines))
    bottom -= GAP
    return { containerID: i + 1, key, y, lines }
  })
})()

const colorOf = (key: Box['key'], v: GlassesView) => (key === 'body' || (key === 'hint' && v.hintBright) ? BRIGHT : DIM)
const sameBox = (key: Box['key'], a: GlassesView, b: GlassesView) => a[key] === b[key] && colorOf(key, a) === colorOf(key, b)

const pageOf = (v: GlassesView) => ({
  containerTotalNum: BOXES.length,
  textObject: BOXES.map(({ containerID, key, y, lines }) => new TextContainerProperty({
    containerID, containerName: key, xPosition: 0, yPosition: y, width: SCREEN_WIDTH, height: boxHeight(lines), paddingLength: BOX_PADDING,
    content: v[key], textColor: colorOf(key, v), isEventCapture: key === 'body' ? 1 : 0,
  })),
})

export async function createGlasses(bridge: EvenAppBridge, view: GlassesView) {
  let shown: GlassesView | null = view
  let wanted = view
  let sending = false
  let failedAt = -Infinity

  const result = await bridge.createStartUpPageContainer(new CreateStartUpPageContainer(pageOf(view)))
  // WebView만 다시 열리면 안경에 페이지가 이미 있어 생성이 거절될 수 있다. 그때는 다음 갱신에서 다시 만든다.
  if (result !== StartUpPageCreateResult.success) shown = null

  async function flush() {
    if (sending) return
    sending = true
    try {
      while (shown !== wanted) {
        const v = wanted
        if (!shown) {
          if (!(await bridge.rebuildPageContainer(new RebuildPageContainer(pageOf(v))))) break
        } else {
          let ok = true
          for (const { containerID, key } of BOXES.filter(({ key }) => !sameBox(key, shown!, v))) {
            if (!(ok = !!(await bridge.textContainerUpgrade(new TextContainerUpgrade({ containerID, containerName: key, content: v[key], textColor: colorOf(key, v) }))))) break
          }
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
    show(next: GlassesView) {
      const changed = !BOXES.every(({ key }) => sameBox(key, next, wanted))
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
