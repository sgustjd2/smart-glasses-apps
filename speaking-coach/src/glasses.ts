// 안경 화면. 앱이 정한 배치(layout)를 그리고, 없거나 그림을 못 보내면 줄마다 띄운 글로 보여 준다.
import type { EvenAppBridge } from '@evenrealities/even_hub_sdk'
import { boxHeight, BODY_LINES, BRIGHT, DIM, ROW_PITCH, ROW_X, SCREEN_HEIGHT, SCREEN_WIDTH } from './device.ts'
import { createScene, type Box, type Layout } from './scene.ts'
import type { GlassesView } from './view.ts'

/** 본문 한 줄씩 상자를 둔다. 맨 아랫줄에서 줄 간격만큼 올려 쌓는다 */
export function textLayout(v: GlassesView): Layout {
  const lines = v.body.split('\n')
  const boxes = Array.from({ length: BODY_LINES }, (_, i): Box => ({
    x: ROW_X, y: SCREEN_HEIGHT - boxHeight(1) - 27 - (BODY_LINES - 1 - i) * ROW_PITCH, w: SCREEN_WIDTH - ROW_X * 2, h: boxHeight(1),
    text: lines[i] || ' ', color: v.focus === undefined || v.focus === i ? BRIGHT : DIM,
  }))
  return { key: 'rows', boxes }
}

export const toLayout = (v: GlassesView, noPics: boolean): Layout => (v.layout && !(noPics && v.layout.pics?.length) ? v.layout : textLayout(v))

export const createGlasses = (bridge: EvenAppBridge, view: GlassesView) => createScene(bridge, view, toLayout)
