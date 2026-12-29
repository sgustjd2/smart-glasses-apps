// 안경 화면. 글은 제자리에서 갱신하고, 약도는 바뀔 때만 그림으로 보낸다.
import {
  CreateStartUpPageContainer, type EvenAppBridge, ImageContainerProperty, ImageRawDataUpdate, ImageRawDataUpdateResult,
  RebuildPageContainer, StartUpPageCreateResult, TextContainerProperty, TextContainerUpgrade,
} from '@evenrealities/even_hub_sdk'
import { BODY_LINES, BOX_PADDING, boxHeight, BRIGHT, DIM, MAP_GAP, MAP_HEIGHT, MAP_WIDTH, ROW_X, SCREEN_WIDTH } from './device.ts'
import { mapPng } from './map.ts'
import type { GlassesView } from './view.ts'

type Key = 'status' | 'title' | 'body' | 'hint' | 'bar'
const KEYS: Key[] = ['body', 'status', 'hint', 'title', 'bar']
const RETRY_MS = 1000
/** 잇달아 이만큼 실패하면 글로만 보여 준다 */
const MAX_FAILURES = 2
const STATUS_Y = 42
const NAME_Y = 88
const BODY_Y = 134
const HINT_Y = 238
const BAR_Y = 4
const MAP = { containerID: 10, containerName: 'map' }
const idOf = (key: Key) => ({ containerID: KEYS.indexOf(key) + 1, containerName: key })
const colorOf = (key: Key) => (key === 'body' || key === 'title' ? BRIGHT : DIM)

/** 층이 바뀌면 페이지를 다시 만들어 앞 층의 약도를 지운다 */
const pageKey = (v: GlassesView) => `${v.map ? `map|${v.map.area}` : ''}|${v.bar ? 'tour' : ''}`
const mapKey = (v: GlassesView) => (v.map ? JSON.stringify(v.map) : '')
const same = (a: GlassesView, b: GlassesView) => KEYS.every((k) => a[k] === b[k]) && mapKey(a) === mapKey(b)

function pageOf(v: GlassesView) {
  const left = ROW_X + (v.map ? MAP_WIDTH + MAP_GAP : 0)
  const box = (key: Key, x: number, y: number, lines: number) => new TextContainerProperty({
    ...idOf(key), xPosition: x, yPosition: y, width: SCREEN_WIDTH - ROW_X - x, height: boxHeight(lines), paddingLength: BOX_PADDING,
    content: v[key] || ' ', textColor: colorOf(key), isEventCapture: key === 'body' ? 1 : 0,
    // 전시 이름은 작품 이름표처럼 테두리를 두른다.
    ...(key === 'title' && v.bar ? { yPosition: y - 2, height: boxHeight(lines) + 6, paddingLength: 6, borderWidth: 1, borderColor: 8, borderRadius: 8 } : null),
  })
  return {
    containerTotalNum: v.map ? 6 : 5,
    textObject: [box('body', left, BODY_Y, BODY_LINES), box('status', ROW_X, STATUS_Y, 1), box('hint', ROW_X, HINT_Y, 1), box('title', left, NAME_Y, 1), box('bar', ROW_X, BAR_Y, 1)],
    ...(v.map ? { imageObject: [new ImageContainerProperty({ ...MAP, xPosition: ROW_X, yPosition: NAME_Y, width: MAP_WIDTH, height: MAP_HEIGHT })] } : null),
  }
}

export async function createGlasses(bridge: EvenAppBridge, first: GlassesView) {
  let shown: GlassesView | null = first
  let wanted = first
  let sentMap = ''
  let failures = 0
  let sending = false
  let failedAt = -Infinity

  const result = await bridge.createStartUpPageContainer(new CreateStartUpPageContainer(pageOf(first)))
  // WebView만 다시 열리면 안경에 페이지가 이미 있어 생성이 거절될 수 있다. 그때는 다음 갱신에서 다시 만든다.
  if (result !== StartUpPageCreateResult.success) shown = null

  const waiting = () => shown !== wanted || mapKey(wanted) !== sentMap
  async function sendMap(v: GlassesView): Promise<boolean> {
    let ok = false
    try {
      // 실패해도 글자로 된 까닭을 돌려주므로 성공인지 따로 본다.
      ok = ImageRawDataUpdateResult.isSuccess(await bridge.updateImageRawData(new ImageRawDataUpdate({ ...MAP, imageData: await mapPng(v.map!) })))
    } catch (error) { console.error('약도를 보내지 못함', error) }
    failures = ok ? 0 : failures + 1
    if (ok) sentMap = mapKey(v)
    return ok
  }
  async function flush() {
    if (sending) return
    sending = true
    try {
      while (waiting()) {
        const v = wanted
        if (!shown || pageKey(shown) !== pageKey(v)) {
          sentMap = ''
          if (!(await bridge.rebuildPageContainer(new RebuildPageContainer(pageOf(v))))) { shown = null; break }
        } else {
          let ok = true
          for (const key of KEYS) {
            if (shown[key] === v[key]) continue
            if (!(ok = !!(await bridge.textContainerUpgrade(new TextContainerUpgrade({ ...idOf(key), content: v[key] || ' ', textColor: colorOf(key) }))))) break
          }
          if (!ok) break
        }
        shown = v
        // 빨리 넘기는 중이면 지나간 약도는 보내지 않는다.
        if (wanted === v && mapKey(v) !== sentMap && !(await sendMap(v))) break
      }
    } catch (error) {
      console.error('안경 화면 갱신 실패', error)
    } finally {
      sending = false
      if (waiting()) failedAt = Date.now()
    }
  }

  return {
    /** 약도를 보낼 수 있는지 */
    canMap: () => failures < MAX_FAILURES,
    /** 자주 불러도 된다. 실패한 갱신은 1초 뒤에 다시 보낸다 */
    show(v: GlassesView) {
      const changed = !same(v, wanted)
      if (changed) wanted = v
      if (changed || (waiting() && Date.now() - failedAt >= RETRY_MS)) void flush()
    },
    /** 다른 화면에 가려졌다 돌아왔을 때 같은 내용도 다시 보낸다 */
    invalidate() {
      shown = null
      failures = 0
      failedAt = -Infinity
    },
  }
}
