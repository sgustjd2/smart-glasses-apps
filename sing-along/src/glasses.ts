// 안경 화면. 상자를 한 번만 만들고, 그 뒤에는 바뀐 글만 제자리에서 갱신한다.
import {
  CreateStartUpPageContainer, type EvenAppBridge, RebuildPageContainer, StartUpPageCreateResult,
  TextContainerProperty, TextContainerUpgrade,
} from '@evenrealities/even_hub_sdk'
import { BOX_PADDING, boxHeight, BODY_LINES, BRIGHT, DIM, NEXT_LINES, ROW_X, SCREEN_WIDTH } from './device.ts'
import type { GlassesView } from './view.ts'

type Key = 'status' | 'body' | 'next' | 'bar'
type Box = { containerID: number; containerName: string; key: Key; y: number; lines: number }
const RETRY_MS = 1000
/** 테두리 상자가 더 차지하는 높이 */
const FRAME = 6
/** 상태, 지금 부를 소절, 이어질 소절, 맨 위의 진행 막대. 사이를 띄운다 */
const boxes: Box[] = ([['status', 79, 1], ['body', 122, BODY_LINES], ['next', 199, NEXT_LINES], ['bar', 36, 1]] as const)
  .map(([key, y, lines], i) => ({ containerID: i + 1, containerName: key, key, y, lines }))
/** 알릴 것(hint)이 있으면 상태 대신 띄운다 */
const textOf = (key: Key, v: GlassesView) => (key === 'status' && v.hint.trim() ? v.hint : v[key] || ' ')

const colorOf = (key: Box['key']) => (key === 'body' ? BRIGHT : DIM)

function pageOf(v: GlassesView) {
  return {
    containerTotalNum: boxes.length,
    textObject: boxes.map(({ containerID, containerName, key, y, lines }) => new TextContainerProperty({
      containerID, containerName, xPosition: ROW_X, yPosition: y, width: SCREEN_WIDTH - ROW_X * 2,
      // 지금 부를 소절만 테두리로 감싼다.
      ...(key === 'body' && v.frame ? { height: boxHeight(lines) + FRAME, paddingLength: 6, borderWidth: 1, borderColor: 8, borderRadius: 8 } : { height: boxHeight(lines), paddingLength: BOX_PADDING }),
      content: textOf(key, v), textColor: colorOf(key), isEventCapture: key === 'body' ? 1 : 0,
    })),
  }
}

const same = (a: GlassesView, b: GlassesView) => a.frame === b.frame && boxes.every(({ key }) => textOf(key, a) === textOf(key, b))

export async function createGlasses(bridge: EvenAppBridge, first: GlassesView) {
  let shown: GlassesView | null = first
  let wanted = first
  let sending = false
  let failedAt = -Infinity

  const result = await bridge.createStartUpPageContainer(new CreateStartUpPageContainer(pageOf(first)))
  // WebView만 다시 열리면 안경에 페이지가 이미 있어 생성이 거절될 수 있다. 그때는 다음 갱신에서 다시 만든다.
  if (result !== StartUpPageCreateResult.success) shown = null

  const write = ({ containerID, containerName, key }: Box, v: GlassesView) =>
    bridge.textContainerUpgrade(new TextContainerUpgrade({ containerID, containerName, content: textOf(key, v), textColor: colorOf(key) }))

  async function flush() {
    if (sending) return
    sending = true
    try {
      while (shown !== wanted) {
        const v = wanted
        // 테두리가 생기거나 없어지면 페이지를 다시 만든다.
        if (!shown || shown.frame !== v.frame) {
          if (!(await bridge.rebuildPageContainer(new RebuildPageContainer(pageOf(v))))) break
        } else {
          // 눌러서 바뀐 것이 먼저 보이게 밝은 글부터 보낸다.
          const changed = boxes.filter(({ key }) => textOf(key, shown!) !== textOf(key, v)).sort((x, y) => colorOf(y.key) - colorOf(x.key))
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
