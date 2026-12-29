// 안경 화면. 앱이 정한 배치(layout)를 그리고, 없으면 줄마다 띄운 글로 보여 준다.
import type { EvenAppBridge } from '@evenrealities/even_hub_sdk'
import { BODY_LINES, BOX_PADDING, BRIGHT, DIM, LINE_HEIGHT, ROW_PITCH, ROW_X, SCREEN_HEIGHT, SCREEN_WIDTH } from './device.ts'
import { createScene, type Layout } from './scene.ts'
import type { GlassesView } from './view.ts'

const boxHeight = (lines: number) => lines * LINE_HEIGHT + BOX_PADDING * 2
/** 아래에서부터 쌓는다. 0은 제목 */
const rowY = (row: number) => SCREEN_HEIGHT - boxHeight(1) - 27 - (BODY_LINES - row) * ROW_PITCH

/** 첫 상자는 제목, 그 아래는 본문 한 줄씩이다 */
export function textLayout(v: GlassesView): Layout {
  const lines = v.body.split('\n')
  const texts = [
    { text: v.title || ' ', color: DIM },
    ...Array.from({ length: BODY_LINES }, (_, i) => ({ text: lines[i] || ' ', color: v.focus === undefined || v.focus === i ? BRIGHT : DIM })),
  ]
  return { key: 'rows', boxes: texts.map((t, i) => ({ ...t, x: ROW_X, y: rowY(i), w: SCREEN_WIDTH - ROW_X * 2, h: boxHeight(1) })) }
}

export const toLayout = (v: GlassesView): Layout => v.layout ?? textLayout(v)

export const createGlasses = (bridge: EvenAppBridge, view: GlassesView) => createScene(bridge, view, toLayout)
