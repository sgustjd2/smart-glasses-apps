// 안경 화면. 곡 이름을 가운데 밝게, 진행 막대를 그 아래에 둔다.
import type { EvenAppBridge } from '@evenrealities/even_hub_sdk'
import { getTextWidth } from '@evenrealities/pretext'
import { boxHeight, BRIGHT, DIM, LINE_WIDTH, ROW_X, SCREEN_WIDTH } from './device.ts'
import type { GlassesView } from './music.ts'
import { createScene, type Box, type Layout } from './scene.ts'
import { oneLine } from './text.ts'

/** 긴 소절은 두 줄에 담는다. 띄어쓰기가 없는 글은 글자에서 나눈다 */
function wrapTwo(text: string): string {
  const chars = [...text]
  let end = 0
  while (end < chars.length && getTextWidth(chars.slice(0, end + 1).join('')) <= LINE_WIDTH) end++
  if (end === chars.length) return oneLine(text) || ' '
  // 가까이에 띄어쓰기가 있으면 낱말을 자르지 않는다.
  const space = chars.lastIndexOf(' ', end)
  const cut = space > end / 2 ? space : end
  return `${oneLine(chars.slice(0, cut).join(''))}\n${oneLine(chars.slice(cut).join(''))}`
}

export function toLayout(v: GlassesView): Layout {
  const row = (y: number, text: string, color: number): Box => ({ x: ROW_X, y, w: SCREEN_WIDTH - ROW_X * 2, h: boxHeight(1), text: oneLine(text) || ' ', color })
  if (v.lyric) {
    const sung = wrapTwo(v.lyric.now)
    return {
      key: 'lyrics',
      boxes: [row(4, v.status, DIM), row(56, v.lyric.before, DIM), { ...row(100, '', BRIGHT), h: boxHeight(2), text: sung }, row(176, v.lyric.after, DIM), row(248, v.time, DIM)],
    }
  }
  return {
    key: 'music',
    boxes: [row(4, v.status, DIM), row(72, v.title, BRIGHT), row(128, v.time, v.on ? BRIGHT : DIM), row(184, v.next, DIM), row(248, v.hint, DIM)],
  }
}

export const createGlasses = (bridge: EvenAppBridge, view: GlassesView) => createScene(bridge, view, toLayout)
