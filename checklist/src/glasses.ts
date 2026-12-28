// 안경 화면. 상자를 한 번만 만들고, 그 뒤에는 바뀐 글만 제자리에서 갱신한다.
import {
  CreateStartUpPageContainer, type EvenAppBridge, RebuildPageContainer, StartUpPageCreateResult,
  TextContainerProperty, TextContainerUpgrade,
} from '@evenrealities/even_hub_sdk'
import { BOX_PADDING, boxHeight, BRIGHT, DIM, ROW_PITCH, ROW_X, ROWS, SCREEN_HEIGHT, SCREEN_WIDTH } from './device.ts'
import type { GlassesView } from './view.ts'

type Slot = { content: string; textColor: number }
const rowY = (row: number) => SCREEN_HEIGHT - boxHeight(1) - 27 - (ROWS - row) * ROW_PITCH

/** 첫 상자는 상태이고 그 아래는 한 줄씩이다. 지금 챙길 것만 밝다 */
export function slots(v: GlassesView): Slot[] {
  const now = v.body.split('\n')
  const lines = [...now, ...v.next.split('\n')]
  return [
    { content: v.hint.trim() ? v.hint : v.status, textColor: v.hintBright ? BRIGHT : DIM },
    ...Array.from({ length: ROWS }, (_, i) => ({ content: lines[i] || ' ', textColor: i < now.length ? BRIGHT : DIM })),
  ]
}

const sameSlot = (a: Slot, b: Slot) => a.content === b.content && a.textColor === b.textColor

function pageOf(v: GlassesView) {
  const list = slots(v)
  return {
    containerTotalNum: list.length,
    textObject: list.map(({ content, textColor }, i) => new TextContainerProperty({
      containerID: i + 1, containerName: `row${i}`, xPosition: ROW_X, yPosition: rowY(i), width: SCREEN_WIDTH - ROW_X * 2, height: boxHeight(1),
      paddingLength: BOX_PADDING, content, textColor, isEventCapture: i ? 0 : 1,
    })),
  }
}

const same = (a: GlassesView, b: GlassesView) => a.body === b.body && slots(a).every((slot, i) => sameSlot(slot, slots(b)[i]))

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
          const before = slots(shown)
          const changed = slots(v).map((slot, i) => ({ ...slot, i })).filter((slot) => !sameSlot(slot, before[slot.i])).sort((x, y) => y.textColor - x.textColor)
          let ok = true
          for (const [n, { i, content, textColor }] of changed.entries()) {
            if (!(ok = !!(await bridge.textContainerUpgrade(new TextContainerUpgrade({ containerID: i + 1, containerName: `row${i}`, content, textColor }))))) break
            // 밝은 글을 모두 보냈으면 지금 챙길 것이 안경에 나온 것이다.
            if (changed[n + 1]?.textColor !== BRIGHT) body = v.body
          }
          if (!ok) break
        }
        shown = v
        body = v.body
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
