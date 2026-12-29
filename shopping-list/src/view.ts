// 안경에 띄울 글을 만든다.
import { getTextWidth } from '@evenrealities/pretext'
import { type Cart, total } from './cart.ts'
import { BODY_LINES, LINE_WIDTH } from './device.ts'
import type { Flow } from './flow.ts'
import type { Box, Layout } from './scene.ts'
import { type Entry, won } from './price.ts'
import { oneLine } from './text.ts'

/** hint가 있으면 제목 대신 띄운다. focus는 밝게 보일 줄(없으면 모두), paragraph는 여러 줄로 넘기는 글 */
export type GlassesView = { status: string; body: string; hint: string; hintBright: boolean; focus?: number; paragraph?: boolean; layout?: Layout }

export const entryText = (e: Entry) => (e.count > 1 ? `${e.name} ${won(e.price)} x ${e.count} = ${won(e.price * e.count)}` : `${e.name} ${won(e.price)}`)
/** 한 줄이 넘으면 이름을 줄인다. 금액은 잘리면 안 된다 */
function entryLine(mark: string, e: Entry): string {
  const chars = [...e.name]
  let line = mark + entryText(e)
  while (chars.length > 1 && getTextWidth(line) > LINE_WIDTH) {
    chars.pop()
    line = mark + entryText({ ...e, name: `${chars.join('')}…` })
  }
  return oneLine(line)
}
export const pagesOf = (c: Cart) => Math.max(1, Math.ceil(c.items.length / BODY_LINES))

/** 상자 폭에 맞게 자른다 */
const fitIn = (text: string, width: number) => {
  const line = oneLine(text)
  if (getTextWidth(line) <= width) return line
  const chars = [...line]
  while (chars.length && getTextWidth(`${chars.join('')}…`) > width) chars.pop()
  return `${chars.join('').trimEnd()}…`
}

/** 수량이 있으면 곱한 금액까지. 금액은 자르지 않는다 */
const priceText = (e: Entry) => (e.count > 1 ? `${won(e.price)} x ${e.count} = ${won(e.price * e.count)}` : won(e.price))
const entryIn = (e: Entry, width: number) => `${fitIn(e.name, width - getTextWidth(` ${priceText(e)}`))} ${priceText(e)}`

/** 왼쪽에 큰 합계, 오른쪽 상자에 가장 최근 것, 그 아래 두 줄 */
function listScene(title: string, sum: number, count: number, items: Entry[]): Layout {
  const [first, ...rest] = items
  return {
    key: 'list',
    boxes: [
      { x: 8, y: 4, w: 560, h: 35, text: title, color: 2 },
      { x: 212, y: 48, w: 360, h: 72, text: `${fitIn(first.name, 340)}\n${fitIn(priceText(first), 340)}`, border: 1 },
      ...[0, 1].map((n): Box => ({ x: 212, y: 136 + n * 46, w: 360, h: 35, text: rest[n] ? entryIn(rest[n], 348) : ' ', color: 2 })),
    ],
    pics: [{ x: 8, y: 48, w: 200, h: 124, ops: [
      ['text', '합계', 4, 28, 24, '#999'],
      ['run', 4, 84, [[won(sum).replace('원', ''), 60], ['원', 28]], 192],
      ['text', `${count}가지`, 4, 118, 24, '#999'],
    ] }],
  }
}

/** 담기 전 확인. 금액과 바뀔 합계는 늦게 오는 그림이 아니라 글로만 보여 준다 */
function chooseScene(title: string, entry: Entry | undefined, sum: number, next: Entry | null | undefined): Layout {
  const after = entry ? `합계 ${won(sum)} → ${won(sum + entry.price * entry.count)}` : `합계 ${won(sum)}`
  return {
    key: 'choose',
    boxes: [
      { x: 8, y: 4, w: 560, h: 35, text: title },
      { x: 8, y: 52, w: 560, h: 72, text: entry ? `${fitIn(entry.name, 540)}\n${priceText(entry)}` : '담지 않기\n합계는 그대로', border: 3 },
      { x: 8, y: 144, w: 560, h: 35, text: after },
      { x: 8, y: 196, w: 560, h: 35, text: next === undefined ? ' ' : `아래: ${next ? entryIn(next, 500) : '담지 않기'}`, color: 2 },
    ],
  }
}

/** waiting: 밀고 난 직후라 누르기를 받지 않는 동안 */
export function glassesView({ cart, phase, voice }: Flow, waiting: boolean): GlassesView {
  const sum = `합계 ${won(total(cart))}`
  const view = (status: string, body: string[], focus?: number): GlassesView => ({ status: oneLine(status), body: body.join('\n'), hint: ' ', hintBright: true, focus })

  if (phase.at === 'listen') return view(sum, ['듣고 있습니다', '예: 우유 삼천이백 원', '누르면 바로 끝'], 0)
  if (phase.at === 'think') return view(sum, ['알아듣는 중입니다'])
  if (phase.at === 'note') return view(sum, [...phase.text.split('\n'), ...(voice === 'ready' ? ['누르면 다시 말하기'] : [])])
  if (phase.at === 'choose') {
    const entry = phase.entries[phase.pick]
    const rows = [...phase.entries, null]
    const first = Math.min(Math.max(0, phase.pick - 1), Math.max(0, rows.length - BODY_LINES))
    const lines = rows.slice(first, first + BODY_LINES).map((e, n) => {
      const mark = first + n === phase.pick ? '> ' : '   '
      return e ? entryLine(mark, e) : `${mark}담지 않기`
    })
    const guide = waiting ? '잠시만요' : entry ? '누르면 담기' : '누르면 담지 않고 닫기'
    const money = entry ? `${sum} → ${won(total(cart) + entry.price * entry.count)}` : sum
    // 세 줄에 다 보이지 않을 수 있어 몇 번째인지 함께 적는다. '담지 않기'도 센다.
    return { ...view(`${phase.pick + 1}/${rows.length} · ${money} · ${guide}`, lines, phase.pick - first), layout: chooseScene(`${phase.pick + 1}/${rows.length} · ${guide}`, entry, total(cart), rows[phase.pick + 1]) }
  }

  const start = voice === 'ready' ? '누르고 말하세요' : voice === 'loading' ? '음성 인식 준비 중' : '폰에서 적어 넣으세요'
  if (!cart.items.length) return view(sum, ['아직 담은 것이 없습니다', start], 0)
  const pages = pagesOf(cart)
  const page = Math.min(phase.page, pages - 1)
  // 방금 담은 것이 맨 위에 온다.
  const items = [...cart.items].reverse().slice(page * BODY_LINES, (page + 1) * BODY_LINES)
  const title = [sum, voice === 'loading' ? '음성 준비 중' : `${cart.items.length}가지`, ...(pages > 1 ? [`${page + 1}/${pages}`] : [])]
  return { ...view(title.join(' · '), items.map((i) => entryLine('', i))), layout: listScene([voice === 'loading' ? '음성 준비 중' : '장보기', ...(pages > 1 ? [`${page + 1}/${pages}`] : [])].join(' · '), total(cart), cart.items.length, items) }
}
