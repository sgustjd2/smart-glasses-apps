// 안경 화면. 글은 제자리에서 갱신하고, 약도는 바뀔 때만 그림으로 보낸다.
import {
  CreateStartUpPageContainer, type EvenAppBridge, ImageContainerProperty, ImageRawDataUpdate, ImageRawDataUpdateResult,
  RebuildPageContainer, StartUpPageCreateResult, TextContainerProperty, TextContainerUpgrade,
} from '@evenrealities/even_hub_sdk'
import { BODY_LINES, BOX_PADDING, boxHeight, BRIGHT, DIM, MAP_GAP, MAP_HEIGHT, MAP_WIDTH, SCREEN_HEIGHT, SCREEN_WIDTH } from './device.ts'
import { mapPng } from './map.ts'
import type { GlassesView } from './view.ts'

type Key = 'status' | 'body' | 'hint'
const KEYS: Key[] = ['body', 'status', 'hint']
const GAP = 4
const RETRY_MS = 1000
/** 잇달아 이만큼 실패하면 글로만 보여 준다 */
const MAX_FAILURES = 2
const HINT_Y = SCREEN_HEIGHT - 4 - boxHeight(1)
const BODY_Y = HINT_Y - GAP - MAP_HEIGHT
const STATUS_Y = BODY_Y - GAP - boxHeight(1)
const MAP = { containerID: 4, containerName: 'map' }
const idOf = (key: Key) => ({ containerID: KEYS.indexOf(key) + 1, containerName: key })

/** 층이 바뀌면 페이지를 다시 만들어 앞 층의 약도를 지운다 */
const pageKey = (v: GlassesView) => (v.map ? `map|${v.map.area}` : '')
const mapKey = (v: GlassesView) => (v.map ? JSON.stringify(v.map) : '')
const same = (a: GlassesView, b: GlassesView) => KEYS.every((k) => a[k] === b[k]) && mapKey(a) === mapKey(b)

function pageOf(v: GlassesView) {
  const left = v.map ? MAP_WIDTH + MAP_GAP : 0
  const line = { xPosition: 0, width: SCREEN_WIDTH, height: boxHeight(1), paddingLength: BOX_PADDING, textColor: DIM, isEventCapture: 0 }
  return {
    containerTotalNum: v.map ? 4 : 3,
    textObject: [
      new TextContainerProperty({ ...line, ...idOf('body'), xPosition: left, yPosition: BODY_Y, width: SCREEN_WIDTH - left, height: boxHeight(BODY_LINES), content: v.body, textColor: BRIGHT, isEventCapture: 1 }),
      new TextContainerProperty({ ...line, ...idOf('status'), yPosition: STATUS_Y, content: v.status }),
      new TextContainerProperty({ ...line, ...idOf('hint'), yPosition: HINT_Y, content: v.hint }),
    ],
    ...(v.map ? { imageObject: [new ImageContainerProperty({ ...MAP, xPosition: 0, yPosition: BODY_Y, width: MAP_WIDTH, height: MAP_HEIGHT })] } : null),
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
            if (!(ok = !!(await bridge.textContainerUpgrade(new TextContainerUpgrade({ ...idOf(key), content: v[key], textColor: key === 'body' ? BRIGHT : DIM }))))) break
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
