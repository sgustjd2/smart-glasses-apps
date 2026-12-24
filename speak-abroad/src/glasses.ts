// 안경 화면. 상자 네 개를 한 번 만들고, 그 뒤로는 바뀐 글만 제자리에서 갱신한다.
import {
  CreateStartUpPageContainer, type EvenAppBridge, RebuildPageContainer, StartUpPageCreateResult,
  TextContainerProperty, TextContainerUpgrade,
} from '@evenrealities/even_hub_sdk'
import { BOX_PADDING, BRIGHT, DIM, LINE_HEIGHT, MAIN_LINES, SCREEN_HEIGHT, SCREEN_WIDTH, SUB_LINES } from './device.ts'
import type { GlassesView } from './view.ts'

const height = (lines: number) => lines * LINE_HEIGHT + BOX_PADDING * 2
const HINT_Y = SCREEN_HEIGHT - height(1)
const SUB_Y = HINT_Y - height(SUB_LINES) - 4
const MAIN_Y = SUB_Y - height(MAIN_LINES) - 4
const HEAD_Y = MAIN_Y - height(1) - 4

const BOXES = [
  { key: 'head', id: 1, y: HEAD_Y, lines: 1, color: DIM },
  { key: 'main', id: 2, y: MAIN_Y, lines: MAIN_LINES, color: BRIGHT },
  { key: 'sub', id: 3, y: SUB_Y, lines: SUB_LINES, color: DIM },
  { key: 'hint', id: 4, y: HINT_Y, lines: 1, color: DIM },
] as const

export async function createGlasses(bridge: EvenAppBridge, first: GlassesView) {
  let wanted = first
  let sending = false

  const page = {
    containerTotalNum: BOXES.length,
    textObject: BOXES.map((b) => new TextContainerProperty({
      containerID: b.id, containerName: b.key, content: first[b.key], textColor: b.color,
      xPosition: 0, yPosition: b.y, width: SCREEN_WIDTH, height: height(b.lines), paddingLength: BOX_PADDING,
      isEventCapture: b.key === 'main' ? 1 : 0,
    })),
  }
  const result = await bridge.createStartUpPageContainer(new CreateStartUpPageContainer(page))
  // WebView만 다시 열리면 안경에 페이지가 이미 있어 생성이 거절될 수 있다.
  const made = result === StartUpPageCreateResult.success
    || (await bridge.rebuildPageContainer(new RebuildPageContainer(page)))
  if (!made) console.error('안경 화면을 만들지 못함', result)
  let shown: Partial<GlassesView> = made ? { ...first } : {}

  const current = () => BOXES.every((b) => shown[b.key] === wanted[b.key])

  async function flush() {
    if (sending) return
    sending = true
    try {
      while (!current()) {
        const v = wanted
        for (const b of BOXES) {
          if (shown[b.key] === v[b.key]) continue
          const ok = await bridge.textContainerUpgrade(
            new TextContainerUpgrade({ containerID: b.id, containerName: b.key, content: v[b.key] }),
          )
          if (!ok) return
          shown[b.key] = v[b.key]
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
      shown = {}
    },
  }
}
