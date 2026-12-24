// 안경 화면. 상자 두 개를 한 번 만들고, 그 뒤로는 바뀐 글만 제자리에서 갱신한다.
import {
  CreateStartUpPageContainer, type EvenAppBridge, RebuildPageContainer, StartUpPageCreateResult,
  TextContainerProperty, TextContainerUpgrade,
} from '@evenrealities/even_hub_sdk'
import { BODY_BOX, BOX_PADDING, BRIGHT, DIM, SCREEN_WIDTH, TITLE_BOX } from './device.ts'
import type { GlassesView } from './view.ts'

const TITLE = { containerID: 1, containerName: 'title' }
const BODY = { containerID: 2, containerName: 'body' }

export async function createGlasses(bridge: EvenAppBridge, first: GlassesView) {
  let shown: GlassesView | null = first
  let wanted = first
  let sending = false

  const box = { xPosition: 0, width: SCREEN_WIDTH, paddingLength: BOX_PADDING }
  const page = {
    containerTotalNum: 2,
    textObject: [
      new TextContainerProperty({ ...box, ...TITLE, ...TITLE_BOX, content: first.title, textColor: DIM, isEventCapture: 0 }),
      new TextContainerProperty({ ...box, ...BODY, ...BODY_BOX, content: first.body, textColor: BRIGHT, isEventCapture: 1 }),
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
        if (shown?.title !== v.title &&
          !(await bridge.textContainerUpgrade(new TextContainerUpgrade({ ...TITLE, content: v.title })))) break
        if (shown?.body !== v.body &&
          !(await bridge.textContainerUpgrade(new TextContainerUpgrade({ ...BODY, content: v.body })))) break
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
      if (v.title !== wanted.title || v.body !== wanted.body) wanted = v
      void flush()
    },
    /** 다른 화면에 가려졌다 돌아왔을 때 같은 내용도 다시 보낸다 */
    invalidate() {
      shown = null
    },
  }
}
