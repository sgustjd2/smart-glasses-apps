// 안경 화면. 상자를 한 번만 만들고, 그 뒤에는 바뀐 글만 제자리에서 갱신한다.
import {
  CreateStartUpPageContainer, type EvenAppBridge, RebuildPageContainer, StartUpPageCreateResult,
  TextContainerProperty, TextContainerUpgrade,
} from '@evenrealities/even_hub_sdk'
import { BOX_PADDING, boxHeight, BRIGHT, DIM, BODY_LINES, SCREEN_HEIGHT, SCREEN_WIDTH } from './device.ts'
import type { GlassesView } from './view.ts'

type Box = { containerID: number; containerName: string; key: Exclude<keyof GlassesView, 'hintBright'>; y: number; lines: number }
const GAP = 4
const boxes: Box[] = []
/** 아래에서부터 쌓는다 */
let bottom = SCREEN_HEIGHT - 4
for (const [key, lines] of [['hint', 1], ['next', BODY_LINES], ['body', BODY_LINES], ['before', 1], ['status', 1]] as const) {
  bottom -= boxHeight(lines)
  boxes.push({ containerID: boxes.length + 1, containerName: key, key, y: bottom, lines })
  bottom -= GAP
}

const colorOf = (key: Box['key'], v: GlassesView) => (key === 'body' || (key === 'hint' && v.hintBright) ? BRIGHT : DIM)
const sameBox = (key: Box['key'], a: GlassesView, b: GlassesView) => a[key] === b[key] && colorOf(key, a) === colorOf(key, b)

function pageOf(v: GlassesView) {
  return {
    containerTotalNum: boxes.length,
    textObject: boxes.map(({ containerID, containerName, key, y, lines }) => new TextContainerProperty({
      containerID, containerName, xPosition: 0, yPosition: y, width: SCREEN_WIDTH, height: boxHeight(lines), paddingLength: BOX_PADDING,
      content: v[key], textColor: colorOf(key, v), isEventCapture: key === 'body' ? 1 : 0,
    })),
  }
}

const same = (a: GlassesView, b: GlassesView) => boxes.every(({ key }) => sameBox(key, a, b))

export async function createGlasses(bridge: EvenAppBridge, first: GlassesView) {
  let shown: GlassesView | null = first
  let wanted = first
  let sending = false
  /** 안경에 나온 것이 확인된 밝은 글 */
  let body: string | null = null

  const result = await bridge.createStartUpPageContainer(new CreateStartUpPageContainer(pageOf(first)))
  // WebView만 다시 열리면 안경에 페이지가 이미 있어 생성이 거절될 수 있다. 그때는 다음 갱신에서 다시 만든다.
  if (result !== StartUpPageCreateResult.success) shown = null
  else body = first.body

  const write = ({ containerID, containerName, key }: Box, v: GlassesView) =>
    bridge.textContainerUpgrade(new TextContainerUpgrade({ containerID, containerName, content: v[key], textColor: colorOf(key, v) }))

  async function flush() {
    if (sending) return
    sending = true
    try {
      while (shown !== wanted) {
        const v = wanted
        if (!shown) {
          if (!(await bridge.rebuildPageContainer(new RebuildPageContainer(pageOf(v))))) break
          body = v.body
        } else {
          // 눌러서 바뀐 것이 먼저 보이게 밝은 글부터 보낸다.
          const changed = boxes.filter(({ key }) => !sameBox(key, shown!, v)).sort((x, y) => colorOf(y.key, v) - colorOf(x.key, v) || (x.key === 'body' ? -1 : 0))
          let ok = true
          for (const box of changed) {
            if (!(ok = !!(await write(box, v)))) break
            if (box.key === 'body') body = v.body
          }
          if (!ok) break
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
    /** 보여 주려는 것이 안경에 나왔는지. 아직이면 누르기를 받지 않는다 */
    ready: () => body === wanted.body,
    /** 다른 화면에 가려졌다 돌아왔을 때 같은 내용도 다시 보낸다 */
    invalidate() {
      shown = null
      body = null
    },
  }
}
