// 안경 화면. 제목 하나를 테두리 안에 띄우고, 아래에 언론사와 시각, 몇 번째인지를 점으로 둔다.
import type { EvenAppBridge } from '@evenrealities/even_hub_sdk'
import { boxHeight, BRIGHT, DIM, ROW_X, SCREEN_WIDTH } from './device.ts'
import type { GlassesView } from './news.ts'
import { createScene, type Box, type Layout } from './scene.ts'

export function toLayout(v: GlassesView): Layout {
  const row = (y: number, text: string, color: number): Box => ({ x: ROW_X, y, w: SCREEN_WIDTH - ROW_X * 2, h: boxHeight(1), text: text || ' ', color })
  // 제목만 테두리 안에 둔다. 테두리가 있으면 안쪽 여백이 2px 더 든다.
  const card: Box = { x: ROW_X, y: 56, w: SCREEN_WIDTH - ROW_X * 2, h: boxHeight(3) + 6, text: v.title || ' ', color: BRIGHT, border: 1 }
  return { key: 'news', boxes: [row(4, v.status, DIM), card, row(178, v.from, DIM), row(240, v.dots, BRIGHT)] }
}

export const createGlasses = (bridge: EvenAppBridge, view: GlassesView) => createScene(bridge, view, toLayout)
