// 안경에 띄울 글을 만든다.
import { getTextWidth } from '@evenrealities/pretext'
import { BODY_LINES, ROWS } from './device.ts'
import { placeOf } from './flow.ts'
import type { Entry, List } from './lists.ts'
import { amountOf, priceOf, totalOf, won } from './price.ts'
import type { Box, Layout } from './scene.ts'
import { oneLine, pagesOf } from './text.ts'

/** 위에서부터 상태, 지금 챙길 것, 그다음 것. body는 밝다. hint는 예산을 넘었을 때만 있고, 상태 대신 밝게 띄운다 */
export type GlassesView = { status: string; body: string; next: string; hint: string; hintBright: boolean; layout?: Layout }

/** 개수를 곱한 것은 계산한 금액도 보여 준다 */
const row = (e: Entry) => `${e.done ? '■' : '□'} ${e.text}${(priceOf(e.text)?.count ?? 1) > 1 ? ` = ${won(amountOf(e.text)!)}` : ''}`

function money(list: List): { paid: string; sum: string; over: number } | null {
  const total = totalOf(list.items)
  if (!total) return null
  return {
    paid: `담음 ${won(total.picked).replace('원', '')} / ${won(total.all)}`,
    sum: `합계 ${won(total.all)}${total.missing ? ` · 가격 없음 ${total.missing}개` : ''}`,
    over: list.budget ? Math.max(0, total.picked - list.budget) : 0,
  }
}

/** 상자 폭에 맞게 자른다 */
const fitIn = (text: string, width: number) => {
  const line = oneLine(text)
  if (getTextWidth(line) <= width) return line
  const chars = [...line]
  while (chars.length && getTextWidth(`${chars.join('')}…`) > width) chars.pop()
  return `${chars.join('').trimEnd()}…`
}

const DOTS = 16
/** 챙긴 것은 ●. 많으면 막대로 줄여 그린다 */
function progressOf(items: List['items']): string {
  if (items.length <= DOTS) return items.map((e) => (e.done ? '●' : '○')).join('')
  const filled = Math.floor((items.filter((e) => e.done).length / items.length) * DOTS)
  return '━'.repeat(filled) + '─'.repeat(DOTS - filled)
}

/** 왼쪽 위에 큰 남은 수, 옆에 진행 기호, 가운데 상자에 지금 챙길 것. 지금 챙길 것이 첫 상자라 가장 먼저 보낸다 */
function sceneOf(list: List, title: string, bright: boolean, body: string, next: string[]): Layout {
  const left = list.items.filter((e) => !e.done).length
  return {
    key: `list-${list.id}`,
    boxes: [
      { x: 8, y: 132, w: 560, h: 72, text: body, border: 1 },
      { x: 8, y: 4, w: 560, h: 35, text: title, color: bright ? 4 : 2 },
      { x: 216, y: 66, w: 360, h: 35, text: fitIn(progressOf(list.items), 348) },
      ...[0, 1].map((n): Box => ({ x: 8, y: 212 + n * 38, w: 560, h: 35, text: next[n] ?? ' ', color: 2 })),
    ],
    pics: [{ x: 8, y: 44, w: 200, h: 80, ops: [['run', 8, 68, [[`${left}`, 72], [' 남음', 28, '#999']], 188]] }],
  }
}

export function glassesView(list: List | null, at: number | null): GlassesView {
  if (!list?.items.length) return { status: '챙길 것 확인', body: '폰에서 챙길 것을\n담으세요', next: ' ', hint: ' ', hintBright: false }
  const { items } = list
  const done = items.filter((e) => e.done).length
  const i = placeOf(items, at)
  const cost = money(list)
  const count = `${done}/${items.length}`
  const now = items[i]
  // 예산을 넘으면 상태 자리에 순번과 함께 알린다.
  const hint = cost?.over ? oneLine(`${count} · 예산 ${won(cost.over)} 넘음`) : ' '
  const status = oneLine(`${count} · ${cost ? cost.paid : (now?.group || list.name)}`)
  const view = (body: string, next: string[]) => ({ status, body, next: next.join('\n') || ' ', hint, hintBright: !!cost?.over, layout: sceneOf(list, cost?.over ? hint : status, !!cost?.over, body, next) })
  if (!now) return view('모두 챙겼습니다', cost ? [oneLine(cost.sum)] : [])
  // 두 줄을 넘으면 두 줄까지만 보여 준다. 상자를 넘은 글은 스크롤되어 밀기와 섞인다.
  const pages = pagesOf(row(now))
  const lines = pages[0].split('\n')
  if (pages.length > 1) lines[BODY_LINES - 1] = oneLine(`${lines[BODY_LINES - 1]}${pages[1]}`)
  // 아래로 밀면 나올 것을 하나만 보여 준다.
  const later = [...items.slice(i + 1), ...items.slice(0, i)].find((e) => !e.done)
  const next = [...(now.done ? ['누르면 되돌리기'] : []), ...(later ? [oneLine(row(later))] : [])]
  return view(lines.join('\n'), next.slice(0, ROWS - lines.length))
}
