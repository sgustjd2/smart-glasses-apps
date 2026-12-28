// 안경 화면. 읽기 쉽게 상자를 띄워 둔다. 배치(목록, 문장)가 바뀔 때만 다시 만들고, 그 밖에는 바뀐 글만 제자리에서 갱신한다.
import {
  CreateStartUpPageContainer, type EvenAppBridge, RebuildPageContainer, StartUpPageCreateResult,
  TextContainerProperty, TextContainerUpgrade,
} from '@evenrealities/even_hub_sdk'
import { BOX_PADDING, BRIGHT, DIM, LINE_HEIGHT, MAIN_LINES, ROW_PITCH, ROW_X, SCREEN_HEIGHT, SCREEN_WIDTH, SUB_LINES } from './device.ts'
import type { GlassesView } from './view.ts'

const height = (lines: number) => lines * LINE_HEIGHT + BOX_PADDING * 2
/** 맨 아랫줄의 위치. 그 위로 줄 간격만큼 올려 쌓는다 */
const LAST = SCREEN_HEIGHT - height(1) - 27

type Slot = { content: string; textColor: number; y: number; height: number }

/** 목록은 제목과 한 줄짜리 상자 셋, 문장은 제목과 밝은 글 상자, 어두운 글 상자다. 두 번째 상자가 입력을 받는다 */
export function slots(v: GlassesView): Slot[] {
  const head = { content: v.head, textColor: DIM, height: height(1) }
  if (v.layout === 'list') {
    const sub = v.sub.split('\n')
    return [
      { ...head, y: LAST - ROW_PITCH * 3 },
      ...[v.main, sub[0], sub[1]].map((text, i) => ({ content: text || ' ', textColor: i ? DIM : BRIGHT, y: LAST - ROW_PITCH * (2 - i), height: height(1) })),
    ]
  }
  return [
    { ...head, y: LAST - ROW_PITCH * 4 },
    { content: v.main, textColor: BRIGHT, y: LAST - ROW_PITCH * 3, height: height(MAIN_LINES) },
    { content: v.sub, textColor: DIM, y: LAST - ROW_PITCH, height: height(SUB_LINES) },
  ]
}

const pageOf = (list: Slot[]) => ({
  containerTotalNum: list.length,
  textObject: list.map(({ content, textColor, y, height }, i) => new TextContainerProperty({
    containerID: i + 1, containerName: `box${i}`, content, textColor,
    xPosition: ROW_X, yPosition: y, width: SCREEN_WIDTH - ROW_X * 2, height, paddingLength: BOX_PADDING,
    isEventCapture: i === 1 ? 1 : 0,
  })),
})

export async function createGlasses(bridge: EvenAppBridge, first: GlassesView) {
  let wanted = first
  let sending = false

  const page = pageOf(slots(first))
  const result = await bridge.createStartUpPageContainer(new CreateStartUpPageContainer(page))
  // WebView만 다시 열리면 안경에 페이지가 이미 있어 생성이 거절될 수 있다.
  const made = result === StartUpPageCreateResult.success
    || (await bridge.rebuildPageContainer(new RebuildPageContainer(page)))
  if (!made) console.error('안경 화면을 만들지 못함', result)
  /** 안경에 올라간 배치와 상자별 글. null이면 다시 만들어야 한다 */
  let shown: { layout: GlassesView['layout']; texts: string[] } | null =
    made ? { layout: first.layout, texts: slots(first).map((s) => s.content) } : null

  const current = () => shown?.layout === wanted.layout && slots(wanted).every((s, i) => shown!.texts[i] === s.content)

  async function flush() {
    if (sending) return
    sending = true
    try {
      while (!current()) {
        const { layout } = wanted
        const next = slots(wanted)
        if (shown?.layout !== layout) {
          if (!(await bridge.rebuildPageContainer(new RebuildPageContainer(pageOf(next))))) return
          shown = { layout, texts: next.map((s) => s.content) }
          continue
        }
        const { texts } = shown
        for (const [i, { content }] of next.entries()) {
          if (texts[i] === content) continue
          if (!(await bridge.textContainerUpgrade(new TextContainerUpgrade({ containerID: i + 1, containerName: `box${i}`, content })))) return
          texts[i] = content
        }
      }
    } catch {
      console.error('안경 화면 갱신 실패')
    } finally {
      sending = false
    }
  }

  return {
    /** 실패한 갱신은 다음 호출 때 다시 보낸다 */
    show(v: GlassesView) {
      wanted = v
      void flush()
    },
    /** 지금 상태의 글이 안경에 모두 표시됐는지 */
    current,
    /** 다른 화면에 가려졌다 돌아왔을 때 같은 내용도 다시 보낸다 */
    invalidate() {
      shown = null
    },
  }
}
