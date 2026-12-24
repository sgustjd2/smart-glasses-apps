// 안경 화면. 상태 한 줄과 대본 네 줄을 아래쪽에 둔다. 밝기는 상자 단위라 대본은 줄마다 상자를 쓴다.
import {
  CreateStartUpPageContainer,
  type EvenAppBridge,
  TextContainerProperty,
  TextContainerUpgrade,
} from '@evenrealities/even_hub_sdk'
import { BODY_LINES, boxHeight, BRIGHT, DIM, LINE_HEIGHT, PADDING, ROW_PITCH, SCREEN_HEIGHT, SCREEN_WIDTH } from './device'
import { nextUpdate, type Row } from './rows'

const STATUS = { containerID: 1, containerName: 'status' }
const rowBox = (i: number) => ({ containerID: 2 + i, containerName: `row${i}` })
const brightness = (row: Row) => (row.bright ? BRIGHT : DIM)
type View = { status: string; rows: Row[] }

export async function createGlasses(bridge: EvenAppBridge, first: View) {
  const bodyTop = SCREEN_HEIGHT - BODY_LINES * ROW_PITCH - PADDING
  const result = await bridge.createStartUpPageContainer(
    new CreateStartUpPageContainer({
      containerTotalNum: 1 + BODY_LINES,
      textObject: [
        new TextContainerProperty({ ...STATUS, xPosition: 0, yPosition: bodyTop - boxHeight(1) - 4, width: SCREEN_WIDTH, height: boxHeight(1), paddingLength: PADDING, content: first.status, textColor: DIM, isEventCapture: 0 }),
        ...first.rows.map((row, i) => new TextContainerProperty({
          ...rowBox(i), xPosition: PADDING, yPosition: bodyTop + i * ROW_PITCH, width: SCREEN_WIDTH - PADDING, height: LINE_HEIGHT,
          paddingLength: 0, content: row.text, textColor: brightness(row), isEventCapture: i === 0 ? 1 : 0,
        })),
      ],
    }),
  )
  if (result !== 0) throw new Error(`안경 화면을 만들지 못했습니다 (${result})`)

  let status = first.status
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
        } else if (status !== wanted.status) {
          const next = wanted.status
          await bridge.textContainerUpgrade(new TextContainerUpgrade({ ...STATUS, content: next }))
          status = next
        } else break
      }
    } finally {
      sending = false
    }
  }
}
