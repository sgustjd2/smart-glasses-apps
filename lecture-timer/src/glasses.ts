// 안경 화면. 상자 두 개를 한 번 만들고, 그 뒤로는 바뀐 글만 제자리에서 갱신한다.
import {
  CreateStartUpPageContainer, type EvenAppBridge, RebuildPageContainer, StartUpPageCreateResult,
  TextContainerProperty, TextContainerUpgrade,
} from '@evenrealities/even_hub_sdk'
import { BOX_PADDING, BRIGHT, DIM, LINE_BOX_HEIGHT, SCREEN_HEIGHT, SCREEN_WIDTH } from './device.ts'
import type { GlassesView } from './view.ts'

const MAIN = { containerID: 1, containerName: 'main' }
const SUB = { containerID: 2, containerName: 'sub' }
const SUB_Y = SCREEN_HEIGHT - LINE_BOX_HEIGHT - 4
const MAIN_Y = SUB_Y - LINE_BOX_HEIGHT - 8

const subColor = (v: GlassesView) => (v.subBright ? BRIGHT : DIM)

export async function createGlasses(bridge: EvenAppBridge, first: GlassesView) {
  let shown: GlassesView | null = first
  let wanted = first
  let sending = false

  const box = { xPosition: 0, width: SCREEN_WIDTH, height: LINE_BOX_HEIGHT, paddingLength: BOX_PADDING }
  const page = {
    containerTotalNum: 2,
    textObject: [
      new TextContainerProperty({
        ...box, ...MAIN, yPosition: MAIN_Y, content: first.main, textColor: BRIGHT, isEventCapture: 1,
      }),
      new TextContainerProperty({
        ...box, ...SUB, yPosition: SUB_Y, content: first.sub, textColor: subColor(first), isEventCapture: 0,
      }),
    ],
  }
  const result = await bridge.createStartUpPageContainer(new CreateStartUpPageContainer(page))
  // WebView만 다시 열리면 안경에 페이지가 이미 있어 생성이 거절될 수 있다.
  if (result !== StartUpPageCreateResult.success && !(await bridge.rebuildPageContainer(new RebuildPageContainer(page)))) {
    console.error('안경 화면을 만들지 못함', result)
    shown = null
  }

  async function flush() {
    if (sending) return
    sending = true
    try {
      while (shown !== wanted) {
        const v = wanted
        if (shown?.main !== v.main) {
          if (!(await bridge.textContainerUpgrade(new TextContainerUpgrade({ ...MAIN, content: v.main })))) break
        }
        if (shown?.sub !== v.sub || shown.subBright !== v.subBright) {
          const sub = new TextContainerUpgrade({ ...SUB, content: v.sub, textColor: subColor(v) })
          if (!(await bridge.textContainerUpgrade(sub))) break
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
      if (v.main !== wanted.main || v.sub !== wanted.sub || v.subBright !== wanted.subBright) wanted = v
      void flush()
    },
    /** 다른 화면에 가려졌다 돌아왔을 때 같은 내용도 다시 보낸다 */
    invalidate() {
      shown = null
    },
  }
}
