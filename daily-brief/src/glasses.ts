// 안경 화면. 앱이 정한 배치(layout)를 그리고, 없거나 그림을 못 보내면 줄마다 띄운 글로 보여 준다.
import type { EvenAppBridge } from '@evenrealities/even_hub_sdk'
import { getTextWidth } from '@evenrealities/pretext'
import { boxHeight, BODY_LINES, BRIGHT, DIM, LINE_WIDTH, ROW_PITCH, ROW_X, SCREEN_HEIGHT, SCREEN_WIDTH } from './device.ts'
import { createScene, type Box, type Layout } from './scene.ts'
import { batteryCorner, type GlassesView } from './brief.ts'

/** 아래에서부터 쌓는다 */
const rowY = (row: number) => SCREEN_HEIGHT - boxHeight(1) - 27 - (BODY_LINES - row) * ROW_PITCH

/** 첫 상자는 제목이고, 알릴 것(hint)이 있으면 제목 대신 띄운다. 그 아래는 본문 한 줄씩이다 */
export function textLayout(v: GlassesView): Layout {
  const row = (y: number, text: string, color: number, h = boxHeight(1)): Box => ({ x: ROW_X, y, w: SCREEN_WIDTH - ROW_X * 2, h, text, color })
  const title = row(rowY(0), v.hint.trim() ? v.hint : v.status || ' ', v.hintBright ? BRIGHT : DIM)
  const lines = v.body.split('\n')
  // 긴 글은 나누지 않고 한 상자에서 여러 줄로 넘긴다. 한 줄에 안 들어가는 오류 문구도 잘리지 않게 여기로 온다.
  if (v.paragraph || lines.some((line) => getTextWidth(line) > LINE_WIDTH)) return { key: 'para', boxes: [title, row(rowY(1), v.body || ' ', BRIGHT, boxHeight(BODY_LINES + 1))] }
  return { key: 'rows', boxes: [title, ...Array.from({ length: BODY_LINES }, (_, i) => row(rowY(i + 1), lines[i] || ' ', v.focus === undefined || v.focus === i ? BRIGHT : DIM))] }
}

export const toLayout = (v: GlassesView, noPics: boolean): Layout => batteryCorner(v.layout && !(noPics && v.layout.pics?.length) ? v.layout : textLayout(v), v.battery)

export const createGlasses = (bridge: EvenAppBridge, view: GlassesView) => createScene(bridge, view, toLayout)
