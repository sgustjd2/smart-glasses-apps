// 안경 화면. 상자를 한 번만 만들고, 그 뒤에는 바뀐 글만 제자리에서 갱신한다.
import {
  CreateStartUpPageContainer, type EvenAppBridge, RebuildPageContainer, StartUpPageCreateResult,
  TextContainerProperty, TextContainerUpgrade,
} from '@evenrealities/even_hub_sdk'
import { bigBoxes, createBigs } from './big.ts'
import { BIG_HEIGHT, BIG_LINES, BOX_PADDING, boxHeight, BODY_LINES, BRIGHT, DIM, SCREEN_HEIGHT, SCREEN_WIDTH } from './device.ts'
import type { GlassesView } from './view.ts'

type Box = { containerID: number; containerName: string; key: 'status' | 'body' | 'hint'; y: number; lines: number }
const GAP = 4
const RETRY_MS = 1000
const FLASH_MS = 1500
/** 아래에서부터 쌓는다. 큰 글자가 있으면 본문 위에 자리를 둔다 */
function stack(bodyLines: number, bigHeight: number) {
  const boxes: Box[] = []
  let bottom = SCREEN_HEIGHT - 4
  let bigY = 0
  for (const [key, lines] of [['hint', 1], ['body', bodyLines], ['status', 1]] as const) {
    if (key === 'status' && bigHeight) { bigY = bottom -= bigHeight; bottom -= GAP }
    bottom -= boxHeight(lines)
    boxes.push({ containerID: boxes.length + 1, containerName: key, key, y: bottom, lines })
    bottom -= GAP
  }
  return { boxes, bigY }
}
const PLAIN = stack(BODY_LINES, 0)
const WITH_BIG = stack(BIG_LINES, BIG_HEIGHT)
const itemsOf = (v: GlassesView) => v.big?.items ?? []
const layoutOf = (v: GlassesView) => (v.big ? WITH_BIG : PLAIN)
/** 이 값이 바뀌면 페이지를 다시 만든다. 다른 것의 큰 글자가 새 글 옆에 남지 않게 한다 */
const pageKey = (v: GlassesView) => (v.big ? `${v.big.of}|${v.big.items.length}` : '')

const colorOf = (key: Box['key'], v: GlassesView) => (key === 'body' || (key === 'hint' && v.hintBright) ? BRIGHT : DIM)
const sameBox = (key: Box['key'], a: GlassesView, b: GlassesView) => a[key] === b[key] && colorOf(key, a) === colorOf(key, b)

function pageOf(v: GlassesView) {
  const { boxes, bigY } = layoutOf(v)
  const images = itemsOf(v).length
  return {
    containerTotalNum: boxes.length + images,
    ...(images ? { imageObject: bigBoxes(images, bigY, BIG_HEIGHT) } : null),
    textObject: boxes.map(({ containerID, containerName, key, y, lines }) => new TextContainerProperty({
      containerID, containerName, xPosition: 0, yPosition: y, width: SCREEN_WIDTH, height: boxHeight(lines), paddingLength: BOX_PADDING,
      content: v[key], textColor: colorOf(key, v), isEventCapture: key === 'body' ? 1 : 0,
    })),
  }
}

const same = (a: GlassesView, b: GlassesView) =>
  PLAIN.boxes.every(({ key }) => sameBox(key, a, b)) && JSON.stringify(a.big) === JSON.stringify(b.big)

export async function createGlasses(bridge: EvenAppBridge, view: GlassesView) {
  const bigs = createBigs(bridge, BIG_HEIGHT)
  /** 큰 글자를 쓸 때와 못 쓸 때의 글을 고른다 */
  const pick = (v: GlassesView): GlassesView => (!v.big ? v : bigs.off() ? { ...v, big: undefined } : { ...v, body: v.big.body, hint: v.big.hint ?? v.hint })
  const first = pick(view)
  let shown: GlassesView | null = first
  let wanted = first
  let sending = false
  let failedAt = -Infinity
  let flashed: { text: string; until: number } | null = null

  const result = await bridge.createStartUpPageContainer(new CreateStartUpPageContainer(pageOf(first)))
  // WebView만 다시 열리면 안경에 페이지가 이미 있어 생성이 거절될 수 있다. 그때는 다음 갱신에서 다시 만든다.
  if (result !== StartUpPageCreateResult.success) shown = null

  const write = ({ containerID, containerName, key }: Box, v: GlassesView) =>
    bridge.textContainerUpgrade(new TextContainerUpgrade({ containerID, containerName, content: v[key], textColor: colorOf(key, v) }))

  async function flush() {
    if (sending) return
    sending = true
    try {
      while (shown !== wanted || bigs.pending(itemsOf(wanted))) {
        const v = wanted
        if (!shown || pageKey(shown) !== pageKey(v)) {
          bigs.cleared()
          if (!(await bridge.rebuildPageContainer(new RebuildPageContainer(pageOf(v))))) { shown = null; break }
        } else {
          // 눌러서 바뀐 것이 먼저 보이게 밝은 글부터 보낸다.
          const changed = layoutOf(v).boxes.filter(({ key }) => !sameBox(key, shown!, v)).sort((x, y) => colorOf(y.key, v) - colorOf(x.key, v))
          let ok = true
          for (const box of changed) if (!(ok = !!(await write(box, v)))) break
          if (!ok) break
        }
        shown = v
        if (!(await bigs.send(itemsOf(v), () => wanted !== v))) break
      }
    } catch (error) {
      console.error('안경 화면 갱신 실패', error)
    } finally {
      sending = false
      if (shown !== wanted || bigs.pending(itemsOf(wanted))) failedAt = Date.now()
    }
  }

  return {
    /** 안내 자리에 잠깐 알린다 */
    flash(text: string) { flashed = { text, until: Date.now() + FLASH_MS } },
    /** 자주 불러도 된다. 실패한 갱신은 1초 뒤에 다시 보낸다 */
    show(next: GlassesView) {
      const picked = pick(next)
      const v = flashed && Date.now() < flashed.until ? { ...picked, hint: flashed.text, hintBright: true } : picked
      const changed = !same(v, wanted)
      if (changed) wanted = v
      if (changed || ((shown !== wanted || bigs.pending(itemsOf(wanted))) && Date.now() - failedAt >= RETRY_MS)) void flush()
    },
    /** 다른 화면에 가려졌다 돌아왔을 때 같은 내용도 다시 보낸다 */
    invalidate() {
      shown = null
      bigs.retry()
      failedAt = -Infinity
    },
  }
}
