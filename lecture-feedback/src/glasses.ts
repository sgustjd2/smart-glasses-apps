// 안경 화면. 첫 화면은 그림을 쓴 배치(scene)를, 나머지는 상자 두 개의 글 화면을 띄운다. 그림을 못 보내면 첫 화면도 글로 보여 준다.
import type { EvenAppBridge } from '@evenrealities/even_hub_sdk'
import { boxHeight, BRIGHT, DIM, QUESTION_LINES, ROW_PITCH, ROW_X, SCREEN_HEIGHT, SCREEN_WIDTH } from './device.ts'
import { createScene, type Layout } from './scene.ts'
import type { GlassesView } from './view.ts'

const ONE = boxHeight(1)
const FOUR = boxHeight(QUESTION_LINES)
/** 맨 아랫줄의 위치. 그 위로 줄 간격만큼 올려 쌓는다 */
const LAST = SCREEN_HEIGHT - ONE - 27

const PLACES = {
  home: { main: { y: LAST - ROW_PITCH, height: ONE }, subY: LAST },
  question: { main: { y: LAST - ROW_PITCH * 2, height: FOUR }, subY: LAST - ROW_PITCH * 3 },
}

const subColor = (v: GlassesView) => (v.subBright ? BRIGHT : DIM)

/** 첫 상자(본문)가 조작을 받는다 */
export function textLayout(v: GlassesView): Layout {
  const place = PLACES[v.layout]
  const box = { x: ROW_X, w: SCREEN_WIDTH - ROW_X * 2 }
  return {
    key: v.layout,
    boxes: [
      { ...box, y: place.main.y, h: place.main.height, text: v.main, color: BRIGHT },
      { ...box, y: place.subY, h: ONE, text: v.sub, color: subColor(v) },
    ],
  }
}

export const toLayout = (v: GlassesView, noPics: boolean): Layout => (v.scene && !(noPics && v.scene.pics?.length) ? v.scene : textLayout(v))

export const createGlasses = (bridge: EvenAppBridge, view: GlassesView) => createScene(bridge, view, toLayout)
