// 안경 화면. 상태 한 줄과 대본 네 줄을 줄 간격을 띄워 둔다. 밝기는 상자 단위라 대본은 줄마다 상자를 쓴다.
import {
  CreateStartUpPageContainer,
  type EvenAppBridge,
  TextContainerProperty,
  TextContainerUpgrade,
} from '@evenrealities/even_hub_sdk'
import { BODY_LINES, boxHeight, BRIGHT, DIM, PADDING, ROW_PITCH, ROW_X, SCREEN_HEIGHT, SCREEN_WIDTH } from './device'
import { nextUpdate, type Row } from './rows'

const STATUS = { containerID: 1, containerName: 'status' }
const rowBox = (i: number) => ({ containerID: 2 + i, containerName: `row${i}` })
const brightness = (row: Row) => (row.bright ? BRIGHT : DIM)
type View = { status: string; rows: Row[]; bar?: string }
/** 안경에서는 상태 앞에 진행 막대를 붙인다 */
const statusOf = (v: View) => (v.bar ? `${v.bar}  ${v.status}` : v.status)

export async function createGlasses(bridge: EvenAppBridge, first: View) {
  // 맨 아랫줄에서 줄 간격만큼 올려 쌓는다.
  const bodyTop = SCREEN_HEIGHT - boxHeight(1) - 27 - (BODY_LINES - 1) * ROW_PITCH
  const result = await bridge.createStartUpPageContainer(
    new CreateStartUpPageContainer({
      containerTotalNum: 1 + BODY_LINES,
      textObject: [
        new TextContainerProperty({ ...STATUS, xPosition: ROW_X, yPosition: bodyTop - ROW_PITCH, width: SCREEN_WIDTH - ROW_X * 2, height: boxHeight(1), paddingLength: PADDING, content: statusOf(first), textColor: DIM, isEventCapture: 0 }),
        ...first.rows.map((row, i) => new TextContainerProperty({
          ...rowBox(i), xPosition: ROW_X, yPosition: bodyTop + i * ROW_PITCH, width: SCREEN_WIDTH - ROW_X * 2, height: boxHeight(1),
          paddingLength: PADDING, content: row.text, textColor: brightness(row), isEventCapture: i === 0 ? 1 : 0,
        })),
      ],
    }),
  )
  if (result !== 0) throw new Error(`안경 화면을 만들지 못했습니다 (${result})`)

  let status = statusOf(first)
  const rows = [...first.rows]
  let wanted = first
  let sending = false
  // 상자를 하나씩 보내고, 보낼 때마다 가장 새로운 내용과 비교한다. 밀린 중간 내용은 건너뛴다.
  return async (view: View) => {
    wanted = view
    if (sending) return
    sending = true
    try {
      for (;;) {
        const i = nextUpdate(rows, wanted.rows)
        if (i >= 0) {
          const row = wanted.rows[i]
          await bridge.textContainerUpgrade(new TextContainerUpgrade({ ...rowBox(i), content: row.text, textColor: brightness(row) }))
          rows[i] = row
        } else if (status !== statusOf(wanted)) {
          const next = statusOf(wanted)
          await bridge.textContainerUpgrade(new TextContainerUpgrade({ ...STATUS, content: next }))
          status = next
        } else break
      }
    } finally {
      sending = false
    }
  }
}
