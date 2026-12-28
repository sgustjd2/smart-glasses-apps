// 안경에 띄울 글을 만든다.
import { getTextWidth } from '@evenrealities/pretext'
import { type Cart, total } from './cart.ts'
import { BODY_LINES, LINE_WIDTH } from './device.ts'
import type { Flow } from './flow.ts'
import { type Entry, won } from './price.ts'
import { oneLine } from './text.ts'

/** hint가 있으면 제목 대신 띄운다. focus는 밝게 보일 줄(없으면 모두), paragraph는 여러 줄로 넘기는 글 */
export type GlassesView = { status: string; body: string; hint: string; hintBright: boolean; focus?: number; paragraph?: boolean }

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
    return view(`${phase.pick + 1}/${rows.length} · ${money} · ${guide}`, lines, phase.pick - first)
  }

  const start = voice === 'ready' ? '누르고 말하세요' : voice === 'loading' ? '음성 인식 준비 중' : '폰에서 적어 넣으세요'
  if (!cart.items.length) return view(sum, ['아직 담은 것이 없습니다', start], 0)
  const pages = pagesOf(cart)
  const page = Math.min(phase.page, pages - 1)
  // 방금 담은 것이 맨 위에 온다.
  const items = [...cart.items].reverse().slice(page * BODY_LINES, (page + 1) * BODY_LINES)
  const title = [sum, voice === 'loading' ? '음성 준비 중' : `${cart.items.length}가지`, ...(pages > 1 ? [`${page + 1}/${pages}`] : [])]
  return view(title.join(' · '), items.map((i) => entryLine('', i)))
}
