// 안경 화면. 읽기 쉽게 줄마다 상자를 따로 두어 띄운다. 상자를 한 번만 만들고, 그 뒤에는 바뀐 글만 제자리에서 갱신한다.
import {
  CreateStartUpPageContainer, type EvenAppBridge, RebuildPageContainer, StartUpPageCreateResult,
  TextContainerProperty, TextContainerUpgrade,
} from '@evenrealities/even_hub_sdk'
import { getTextWidth } from '@evenrealities/pretext'
import { BOX_PADDING, boxHeight, BODY_LINES, BRIGHT, DIM, ROW_PITCH, LINE_WIDTH, ROW_X, SCREEN_HEIGHT, SCREEN_WIDTH } from './device.ts'
import type { Card, GlassesView } from './view.ts'

type Slot = { content: string; textColor: number; y: number; height: number; x?: number; width?: number; border?: number }
const RETRY_MS = 1000
/** 아래에서부터 쌓는다 */
const rowY = (row: number) => SCREEN_HEIGHT - boxHeight(1) - 27 - (BODY_LINES - row) * ROW_PITCH

const fitIn = (text: string, width: number) => {
  if (getTextWidth(text) <= width) return text
  const chars = [...text]
  while (chars.length && getTextWidth(`${chars.join('')}…`) > width) chars.pop()
  return `${chars.join('')}…`
}

/** 답 화면: 왼쪽 위 배지, 그 옆에 질문(알릴 것이 있으면 그것), 가운데 답, 아래 장 막대. 첫 상자는 답이다 */
function cardSlots(v: GlassesView, { badge, title, bar }: Card): Slot[] {
  const name = fitIn(badge, 180)
  const badgeWidth = Math.ceil(getTextWidth(name)) + 24
  const x = ROW_X + badgeWidth + 8
  const width = SCREEN_WIDTH - ROW_X - x
  return [
    { content: v.body || ' ', textColor: BRIGHT, y: 68, height: boxHeight(BODY_LINES + 1) },
    { content: name, textColor: BRIGHT, y: 8, height: boxHeight(1) + 6, width: badgeWidth, border: 1 },
    { content: v.hint.trim() ? fitIn(v.hint, width - 16) : fitIn(title, width - 16), textColor: v.hintBright ? BRIGHT : DIM, y: 11, height: boxHeight(1), x, width },
    { content: bar, textColor: DIM, y: 226, height: boxHeight(1) },
  ]
}

/** 첫 상자는 제목이고, 알릴 것(hint)이 있으면 제목 대신 띄운다. 그 아래는 본문 한 줄씩이다 */
export function slots(v: GlassesView): Slot[] {
  if (v.card) return cardSlots(v, v.card)
  const title = { content: v.hint.trim() ? v.hint : v.status || ' ', textColor: v.hintBright ? BRIGHT : DIM, y: rowY(0), height: boxHeight(1) }
  const lines = v.body.split('\n')
  // 긴 글은 나누지 않고 한 상자에서 여러 줄로 넘긴다. 한 줄에 안 들어가는 오류 문구도 잘리지 않게 여기로 온다.
  if (v.paragraph || lines.some((line) => getTextWidth(line) > LINE_WIDTH)) return [title, { content: v.body || ' ', textColor: BRIGHT, y: rowY(1), height: boxHeight(BODY_LINES + 1) }]
  return [title, ...Array.from({ length: BODY_LINES }, (_, i) => ({ content: lines[i] || ' ', textColor: v.focus === undefined || v.focus === i ? BRIGHT : DIM, y: rowY(i + 1), height: boxHeight(1) }))]
}

const same = (a: Slot, b: Slot) => a.content === b.content && a.textColor === b.textColor
/** 상자의 자리나 테두리가 달라지면 페이지를 다시 만든다 */
const shapeOf = (list: Slot[]) => JSON.stringify(list.map((s) => [s.x, s.y, s.width, s.height, s.border]))
const unchanged = (a: Slot[], b: Slot[]) => shapeOf(a) === shapeOf(b) && a.every((slot, i) => same(slot, b[i]))

const pageOf = (list: Slot[]) => ({
  containerTotalNum: list.length,
  textObject: list.map(({ content, textColor, y, height, x = ROW_X, width = SCREEN_WIDTH - ROW_X * 2, border = 0 }, i) => new TextContainerProperty({
    containerID: i + 1, containerName: `row${i}`, xPosition: x, yPosition: y, width, height,
    paddingLength: border ? 6 : BOX_PADDING, borderWidth: border, borderColor: 8, borderRadius: border ? 8 : 0,
    content, textColor, isEventCapture: i ? 0 : 1,
  })),
})

export async function createGlasses(bridge: EvenAppBridge, view: GlassesView) {
  let wanted = slots(view)
  let shown: Slot[] | null = wanted
  let sending = false
  let failedAt = -Infinity

  const result = await bridge.createStartUpPageContainer(new CreateStartUpPageContainer(pageOf(wanted)))
  // WebView만 다시 열리면 안경에 페이지가 이미 있어 생성이 거절될 수 있다. 그때는 다음 갱신에서 다시 만든다.
  if (result !== StartUpPageCreateResult.success) shown = null

  async function flush() {
    if (sending) return
    sending = true
    try {
      while (shown !== wanted) {
        const next = wanted
        if (!shown || shapeOf(shown) !== shapeOf(next)) {
          if (!(await bridge.rebuildPageContainer(new RebuildPageContainer(pageOf(next))))) break
        } else {
          let ok = true
          for (const [i, { content, textColor }] of next.entries()) {
            if (same(next[i], shown[i])) continue
            if (!(ok = !!(await bridge.textContainerUpgrade(new TextContainerUpgrade({ containerID: i + 1, containerName: `row${i}`, content, textColor }))))) break
          }
          if (!ok) break
        }
        shown = next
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
    show(view: GlassesView) {
      const next = slots(view)
      const changed = !unchanged(next, wanted)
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
