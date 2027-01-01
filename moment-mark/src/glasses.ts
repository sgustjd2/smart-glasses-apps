// 안경 화면. 가운데를 비우고 아래 세 줄에 둔다.
import type { EvenAppBridge } from '@evenrealities/even_hub_sdk'
import { boxHeight, BRIGHT, DIM, ROW_PITCH, ROW_X, SCREEN_HEIGHT, SCREEN_WIDTH } from './device.ts'
import { createScene, type Layout } from './scene.ts'
import type { GlassesView } from './view.ts'

export function toLayout(v: GlassesView): Layout {
  const row = (i: number, text: string, color: number) => ({ x: ROW_X, y: SCREEN_HEIGHT - boxHeight(1) - (2 - i) * ROW_PITCH - 8, w: SCREEN_WIDTH - ROW_X * 2, h: boxHeight(1), text, color })
  return { key: 'mark', boxes: [row(0, v.title, DIM), row(1, v.body, BRIGHT), row(2, v.note, DIM)] }
}

export const createGlasses = (bridge: EvenAppBridge, view: GlassesView) => createScene(bridge, view, toLayout)
