// 안경 화면. 전체 화면은 요약 아래에 항목을 카드로 두고, 자세히 보기는 한 상자에 여러 줄을 담는다.
import type { EvenAppBridge } from '@evenrealities/even_hub_sdk'
import { getTextWidth } from '@evenrealities/pretext'
import { boxHeight, BODY_LINES, BRIGHT, DIM, ROW_X, SCREEN_WIDTH } from './device.ts'
import { createScene, type Box, type Layout } from './scene.ts'
import { type GlassesView, summaryText } from './recap.ts'

const WIDE = SCREEN_WIDTH - ROW_X * 2
const HALF = (WIDE - 8) / 2
const CARD_H = 70

/** 카드 폭에 맞게 자른다 */
function fit(text: string, width: number): string {
  if (getTextWidth(text) <= width) return text
  const chars = [...text]
  while (chars.length && getTextWidth(`${chars.join('')}…`) > width) chars.pop()
  return `${chars.join('').trimEnd()}…`
}

export function toLayout(v: GlassesView): Layout {
  const title: Box = { x: ROW_X, y: 4, w: WIDE, h: boxHeight(1), text: v.hint.trim() ? v.hint : v.status, color: v.hintBright ? BRIGHT : DIM }
  if (!v.cards) return { key: 'para', boxes: [title, { x: ROW_X, y: 56, w: WIDE, h: boxHeight(BODY_LINES), text: v.body || ' ', color: BRIGHT }] }
  const summary: Box[] = v.summary ? [{ x: ROW_X, y: 40, w: WIDE, h: boxHeight(3), text: summaryText(v.summary.text), color: v.summary.on ? BRIGHT : DIM }] : []
  const top = v.summary ? 134 : 56
  const count = v.cards.length
  const cards = v.cards.map(({ head, sub, on }, i): Box => {
    // 홀수 개면 마지막 카드가 한 줄을 다 쓴다.
    const w = i === count - 1 && count % 2 ? WIDE : HALF
    return { x: ROW_X + (i % 2) * (HALF + 8), y: top + Math.floor(i / 2) * (CARD_H + 8), w, h: CARD_H, text: `${fit(`${on ? '> ' : ''}${head}`, w - 16)}\n${fit(sub, w - 16)}`, color: on ? BRIGHT : DIM, border: 1 }
  })
  return { key: 'cards', boxes: [title, ...summary, ...cards] }
}

export const createGlasses = (bridge: EvenAppBridge, view: GlassesView) => createScene(bridge, view, toLayout)
