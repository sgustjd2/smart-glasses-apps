// 안경 화면. 앱이 정한 배치(layout)를 그리고, 없거나 그림을 못 보내면 글 세 줄로 보여 준다.
import type { EvenAppBridge } from '@evenrealities/even_hub_sdk'
import { BRIGHT, DIM, LINE_BOX_HEIGHT, ROW_PITCH, ROW_X, SCREEN_HEIGHT, SCREEN_WIDTH } from './device.ts'
import { createScene, type Box, type Layout } from './scene.ts'
import type { GlassesView } from './view.ts'

/** 맨 아래 줄. 줄은 여기서부터 위로 띄워 둔다 */
const LAST_Y = SCREEN_HEIGHT - LINE_BOX_HEIGHT - 27

export function textLayout(v: GlassesView): Layout {
  const row = (rows: number, text: string, color: number): Box => ({ x: ROW_X, y: LAST_Y - rows * ROW_PITCH, w: SCREEN_WIDTH - ROW_X * 2, h: LINE_BOX_HEIGHT, text, color })
  return { key: 'rows', boxes: [row(3, v.title, DIM), row(2, v.main, BRIGHT), row(1, v.sub, v.subBright ? BRIGHT : DIM)] }
}

export const toLayout = (v: GlassesView, noPics: boolean): Layout => (v.layout && !(noPics && v.layout.pics?.length) ? v.layout : textLayout(v))

export const createGlasses = (bridge: EvenAppBridge, view: GlassesView) => createScene(bridge, view, toLayout)
