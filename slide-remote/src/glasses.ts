// 안경 화면. 상자 네 개를 한 번만 만들고, 그 뒤에는 바뀐 글만 제자리에서 갱신한다.
import {
  CreateStartUpPageContainer, type EvenAppBridge, RebuildPageContainer, StartUpPageCreateResult,
  TextContainerProperty, TextContainerUpgrade,
} from '@evenrealities/even_hub_sdk'
import { BOX_PADDING, boxHeight, BRIGHT, DIM, NOTE_LINES, ROW_PITCH, ROW_X, SCREEN_HEIGHT, SCREEN_WIDTH } from './device.ts'
import type { GlassesView } from './view.ts'

const NOTE = { containerID: 1, containerName: 'note' }
const STATUS = { containerID: 2, containerName: 'status' }
const NEXT = { containerID: 3, containerName: 'next' }
const NEXT_Y = SCREEN_HEIGHT - boxHeight(1) - 27
const NOTE_Y = NEXT_Y - ROW_PITCH * 3
const STATUS_Y = NOTE_Y - ROW_PITCH
const BAR = { containerID: 4, containerName: 'bar' }
const BAR_Y = 4
/** 발표가 열려 있으면 다음 제목을 테두리 카드에 담는다 */
const framed = (v: GlassesView) => !!v.bar

const statusColor = (v: GlassesView) => (v.statusBright ? BRIGHT : DIM)

function pageOf(v: GlassesView) {
  const box = { xPosition: ROW_X, width: SCREEN_WIDTH - ROW_X * 2, paddingLength: BOX_PADDING, height: boxHeight(1), isEventCapture: 0 }
  return {
    containerTotalNum: 4,
    textObject: [
      new TextContainerProperty({ ...box, ...NOTE, yPosition: NOTE_Y, height: boxHeight(NOTE_LINES), content: v.note, textColor: BRIGHT, isEventCapture: 1 }),
      new TextContainerProperty({ ...box, ...STATUS, yPosition: STATUS_Y, content: v.status, textColor: statusColor(v) }),
      new TextContainerProperty({ ...box, ...NEXT, yPosition: NEXT_Y, content: v.next, textColor: DIM, ...(framed(v) ? { yPosition: NEXT_Y - 3, height: boxHeight(1) + 6, paddingLength: 6, borderWidth: 1, borderColor: 8, borderRadius: 8 } : null) }),
      new TextContainerProperty({ ...box, ...BAR, yPosition: BAR_Y, content: v.bar || ' ', textColor: DIM }),
    ],
  }
}

const same = (a: GlassesView, b: GlassesView) =>
  a.note === b.note && a.status === b.status && a.statusBright === b.statusBright && a.next === b.next && a.bar === b.bar

export async function createGlasses(bridge: EvenAppBridge, first: GlassesView) {
  let shown: GlassesView | null = first
  let wanted = first
  let sending = false

  const result = await bridge.createStartUpPageContainer(new CreateStartUpPageContainer(pageOf(first)))
  // WebView만 다시 열리면 안경에 페이지가 이미 있어 생성이 거절될 수 있다. 그때는 다음 갱신에서 다시 만든다.
  if (result !== StartUpPageCreateResult.success) shown = null

  const write = (box: typeof NOTE, content: string, textColor: number) =>
    bridge.textContainerUpgrade(new TextContainerUpgrade({ ...box, content, textColor }))

  async function flush() {
    if (sending) return
    sending = true
    try {
      while (shown !== wanted) {
        const v = wanted
        if (!shown || framed(shown) !== framed(v)) {
          if (!(await bridge.rebuildPageContainer(new RebuildPageContainer(pageOf(v))))) break
        } else {
          if (shown.note !== v.note && !(await write(NOTE, v.note, BRIGHT))) break
          if ((shown.status !== v.status || shown.statusBright !== v.statusBright) && !(await write(STATUS, v.status, statusColor(v)))) break
          if (shown.next !== v.next && !(await write(NEXT, v.next, DIM))) break
          if (shown.bar !== v.bar && !(await write(BAR, v.bar || ' ', DIM))) break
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
