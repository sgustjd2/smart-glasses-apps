// 안경 화면. 상자 두 개만 쓴다. 배치가 바뀔 때만 다시 만들고, 그 밖에는 바뀐 글만 제자리에서 갱신한다.
import {
  CreateStartUpPageContainer, type EvenAppBridge, RebuildPageContainer, StartUpPageCreateResult,
  TextContainerProperty, TextContainerUpgrade,
} from '@evenrealities/even_hub_sdk'
import { BOX_PADDING, boxHeight, BRIGHT, DIM, QUESTION_LINES, SCREEN_HEIGHT, SCREEN_WIDTH } from './device.ts'
import type { GlassesView } from './view.ts'

const MAIN = { containerID: 1, containerName: 'main' }
const SUB = { containerID: 2, containerName: 'sub' }
const GAP = 8
const BOTTOM = SCREEN_HEIGHT - 4
const ONE = boxHeight(1)
const FOUR = boxHeight(QUESTION_LINES)

const PLACES = {
  home: { main: { y: BOTTOM - ONE - GAP - ONE, height: ONE }, subY: BOTTOM - ONE },
  question: { main: { y: BOTTOM - FOUR, height: FOUR }, subY: BOTTOM - FOUR - GAP - ONE },
}

const subColor = (v: GlassesView) => (v.subBright ? BRIGHT : DIM)

function pageOf(v: GlassesView) {
  const place = PLACES[v.layout]
  const box = { xPosition: 0, width: SCREEN_WIDTH, paddingLength: BOX_PADDING }
  return {
    containerTotalNum: 2,
    textObject: [
      new TextContainerProperty({
        ...box, ...MAIN, yPosition: place.main.y, height: place.main.height, content: v.main, textColor: BRIGHT,
        isEventCapture: 1,
      }),
      new TextContainerProperty({
        ...box, ...SUB, yPosition: place.subY, height: ONE, content: v.sub, textColor: subColor(v), isEventCapture: 0,
      }),
    ],
  }
}

const same = (a: GlassesView, b: GlassesView) =>
  a.layout === b.layout && a.main === b.main && a.sub === b.sub && a.subBright === b.subBright

export async function createGlasses(bridge: EvenAppBridge, first: GlassesView) {
  let shown: GlassesView | null = first
  let wanted = first
  let sending = false

  const result = await bridge.createStartUpPageContainer(new CreateStartUpPageContainer(pageOf(first)))
  // WebView만 다시 열리면 안경에 페이지가 이미 있어 생성이 거절될 수 있다. 그때는 다음 갱신에서 다시 만든다.
  if (result !== StartUpPageCreateResult.success) shown = null

  async function flush() {
    if (sending) return
    sending = true
    try {
      while (shown !== wanted) {
        const v = wanted
        if (shown?.layout !== v.layout) {
          if (!(await bridge.rebuildPageContainer(new RebuildPageContainer(pageOf(v))))) break
        } else {
          if (shown.main !== v.main) {
            if (!(await bridge.textContainerUpgrade(new TextContainerUpgrade({ ...MAIN, content: v.main })))) break
          }
          if (shown.sub !== v.sub || shown.subBright !== v.subBright) {
            const sub = new TextContainerUpgrade({ ...SUB, content: v.sub, textColor: subColor(v) })
            if (!(await bridge.textContainerUpgrade(sub))) break
          }
        }
        shown = v
      }
    } catch (error) {
      console.error('안경 화면 갱신 실패', error)
    } finally {
      sending = false
    }
  }

  return {
    /** 실패한 갱신은 다음 호출 때 다시 보낸다 */
    show(v: GlassesView) {
      if (!same(v, wanted)) wanted = v
      void flush()
    },
    /** 다른 화면에 가려졌다 돌아왔을 때 같은 내용도 다시 보낸다 */
    invalidate() {
      shown = null
    },
  }
}
