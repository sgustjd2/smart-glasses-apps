// 안경 화면. 상자 세 개를 한 번만 만들고, 그 뒤에는 바뀐 글만 제자리에서 갱신한다.
import {
  CreateStartUpPageContainer, type EvenAppBridge, RebuildPageContainer, StartUpPageCreateResult,
  TextContainerProperty, TextContainerUpgrade,
} from '@evenrealities/even_hub_sdk'
import { BOX_PADDING, boxHeight, BRIGHT, DIM, BODY_LINES, SCREEN_HEIGHT, SCREEN_WIDTH } from './device.ts'
import type { GlassesView } from './view.ts'

const BODY = { containerID: 1, containerName: 'body' }
const STATUS = { containerID: 2, containerName: 'status' }
const NEXT = { containerID: 3, containerName: 'next' }
const GAP = 8
const NEXT_Y = SCREEN_HEIGHT - 4 - boxHeight(1)
const BODY_Y = NEXT_Y - GAP - boxHeight(BODY_LINES)
const STATUS_Y = BODY_Y - GAP - boxHeight(1)

const statusColor = (v: GlassesView) => (v.statusBright ? BRIGHT : DIM)

function pageOf(v: GlassesView) {
  const box = { xPosition: 0, width: SCREEN_WIDTH, paddingLength: BOX_PADDING, height: boxHeight(1), isEventCapture: 0 }
  return {
    containerTotalNum: 3,
    textObject: [
      new TextContainerProperty({ ...box, ...BODY, yPosition: BODY_Y, height: boxHeight(BODY_LINES), content: v.body, textColor: BRIGHT, isEventCapture: 1 }),
      new TextContainerProperty({ ...box, ...STATUS, yPosition: STATUS_Y, content: v.status, textColor: statusColor(v) }),
      new TextContainerProperty({ ...box, ...NEXT, yPosition: NEXT_Y, content: v.next, textColor: DIM }),
    ],
  }
}

const same = (a: GlassesView, b: GlassesView) =>
  a.body === b.body && a.status === b.status && a.statusBright === b.statusBright && a.next === b.next

export async function createGlasses(bridge: EvenAppBridge, first: GlassesView) {
  let shown: GlassesView | null = first
  let wanted = first
  let sending = false

  const result = await bridge.createStartUpPageContainer(new CreateStartUpPageContainer(pageOf(first)))
  // WebView만 다시 열리면 안경에 페이지가 이미 있어 생성이 거절될 수 있다. 그때는 다음 갱신에서 다시 만든다.
  if (result !== StartUpPageCreateResult.success) shown = null

  const write = (box: typeof BODY, content: string, textColor: number) =>
    bridge.textContainerUpgrade(new TextContainerUpgrade({ ...box, content, textColor }))

  async function flush() {
    if (sending) return
    sending = true
    try {
      while (shown !== wanted) {
        const v = wanted
        if (!shown) {
          if (!(await bridge.rebuildPageContainer(new RebuildPageContainer(pageOf(v))))) break
        } else {
          if (shown.body !== v.body && !(await write(BODY, v.body, BRIGHT))) break
          if ((shown.status !== v.status || shown.statusBright !== v.statusBright) && !(await write(STATUS, v.status, statusColor(v)))) break
          if (shown.next !== v.next && !(await write(NEXT, v.next, DIM))) break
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
