// 안경 화면. 상자를 한 번 만들고, 그 뒤로는 바뀐 것만 제자리에서 갱신한다.
import {
  CreateStartUpPageContainer, type EvenAppBridge, RebuildPageContainer, StartUpPageCreateResult,
  TextContainerProperty, TextContainerUpgrade,
} from '@evenrealities/even_hub_sdk'
import { bigBoxes, createBigs } from './big.ts'
import { BIG_HEIGHT, BOX_PADDING, BRIGHT, DIM, LINE_BOX_HEIGHT, SCREEN_HEIGHT, SCREEN_WIDTH } from './device.ts'
import type { GlassesView } from './view.ts'

const MAIN = { containerID: 1, containerName: 'main' }
const SUB = { containerID: 2, containerName: 'sub' }
const SUB_Y = SCREEN_HEIGHT - LINE_BOX_HEIGHT - 4
const MAIN_Y = SUB_Y - LINE_BOX_HEIGHT - 8
const BIG_Y = SUB_Y - BIG_HEIGHT - 4
const RETRY_MS = 1000

const subColor = (v: GlassesView) => (v.subBright ? BRIGHT : DIM)
const itemsOf = (v: GlassesView) => (v.big ? [v.big] : [])
const same = (a: GlassesView, b: GlassesView) =>
  a.main === b.main && a.sub === b.sub && a.subBright === b.subBright && JSON.stringify(a.big) === JSON.stringify(b.big)

/** 큰 글자가 있으면 남은 시간을 그림으로, 없으면 글로 보여 준다 */
function pageOf(v: GlassesView) {
  const box = { xPosition: 0, width: SCREEN_WIDTH, height: LINE_BOX_HEIGHT, paddingLength: BOX_PADDING }
  const sub = new TextContainerProperty({ ...box, ...SUB, yPosition: SUB_Y, content: v.sub, textColor: subColor(v), isEventCapture: v.big ? 1 : 0 })
  if (v.big) return { containerTotalNum: 2, textObject: [sub], imageObject: bigBoxes(1, BIG_Y, BIG_HEIGHT) }
  const main = new TextContainerProperty({ ...box, ...MAIN, yPosition: MAIN_Y, content: v.main, textColor: BRIGHT, isEventCapture: 1 })
  return { containerTotalNum: 2, textObject: [main, sub] }
}

export async function createGlasses(bridge: EvenAppBridge, view: GlassesView) {
  const bigs = createBigs(bridge, BIG_HEIGHT)
  /** 큰 글자를 보낼 수 없으면 글로 보여 준다 */
  const pick = (v: GlassesView): GlassesView => (v.big && bigs.off() ? { ...v, big: undefined } : v)
  const first = pick(view)
  let shown: GlassesView | null = first
  let wanted = first
  let sending = false
  let failedAt = -Infinity

  const result = await bridge.createStartUpPageContainer(new CreateStartUpPageContainer(pageOf(first)))
  // WebView만 다시 열리면 안경에 페이지가 이미 있어 생성이 거절될 수 있다. 그때는 다음 갱신에서 다시 만든다.
  if (result !== StartUpPageCreateResult.success) shown = null

  const waiting = () => shown !== wanted || bigs.pending(itemsOf(wanted))
  async function flush() {
    if (sending) return
    sending = true
    try {
      while (waiting()) {
        const v = wanted
        if (!shown || !shown.big !== !v.big) {
          bigs.cleared()
          if (!(await bridge.rebuildPageContainer(new RebuildPageContainer(pageOf(v))))) { shown = null; break }
        } else {
          if (!v.big && shown.main !== v.main) {
            if (!(await bridge.textContainerUpgrade(new TextContainerUpgrade({ ...MAIN, content: v.main })))) break
          }
          if (shown.sub !== v.sub || shown.subBright !== v.subBright) {
            const sub = new TextContainerUpgrade({ ...SUB, content: v.sub, textColor: subColor(v) })
            if (!(await bridge.textContainerUpgrade(sub))) break
          }
        }
        shown = v
        if (!(await bigs.send(itemsOf(v), () => wanted !== v))) break
      }
    } catch (error) {
      console.error('안경 화면 갱신 실패', error)
    } finally {
      sending = false
      if (waiting()) failedAt = Date.now()
    }
  }

  return {
    /** 자주 불러도 된다. 실패한 갱신은 1초 뒤에 다시 보낸다 */
    show(next: GlassesView) {
      const v = pick(next)
      const changed = !same(v, wanted)
      if (changed) wanted = v
      if (changed || (waiting() && Date.now() - failedAt >= RETRY_MS)) void flush()
    },
    /** 다른 화면에 가려졌다 돌아왔을 때 같은 내용도 다시 보낸다 */
    invalidate() {
      shown = null
      bigs.retry()
      failedAt = -Infinity
    },
  }
}
