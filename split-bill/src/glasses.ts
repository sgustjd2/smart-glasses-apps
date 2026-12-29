// 안경 화면. 앱이 정한 배치(layout)를 그리고, 없거나 그림을 못 보내면 줄마다 띄운 글로 보여 준다.
import type { EvenAppBridge } from '@evenrealities/even_hub_sdk'
import { boxHeight, BODY_LINES, BRIGHT, DIM, ROW_PITCH, ROW_X, SCREEN_HEIGHT, SCREEN_WIDTH } from './device.ts'
import { createScene, type Box, type Layout } from './scene.ts'
import type { GlassesView } from './view.ts'

/** 아래에서부터 쌓는다 */
const rowY = (row: number) => SCREEN_HEIGHT - boxHeight(1) - 27 - (BODY_LINES - row) * ROW_PITCH

/** 첫 상자는 제목이고, 알릴 것(hint)이 있으면 제목 대신 띄운다. 그 아래는 본문 한 줄씩이다 */
export function textLayout(v: GlassesView): Layout {
  const row = (i: number, text: string, color: number): Box => ({ x: ROW_X, y: rowY(i), w: SCREEN_WIDTH - ROW_X * 2, h: boxHeight(1), text, color })
  const lines = v.body.split('\n')
  return {
    key: 'rows',
    boxes: [row(0, v.hint.trim() ? v.hint : v.status || ' ', v.hintBright ? BRIGHT : DIM),
      ...Array.from({ length: BODY_LINES }, (_, i) => row(i + 1, lines[i] || ' ', v.focus === undefined || v.focus === i ? BRIGHT : DIM))],
  }
}

export const toLayout = (v: GlassesView, noPics: boolean): Layout => (v.layout && !(noPics && v.layout.pics?.length) ? v.layout : textLayout(v))

export const createGlasses = (bridge: EvenAppBridge, view: GlassesView) => createScene(bridge, view, toLayout)
