// 안경에 띄울 글을 만든다.
import { type Cart, total } from './cart.ts'
import { BODY_LINES } from './device.ts'
import type { Flow } from './flow.ts'
import { type Entry, won } from './price.ts'
import { oneLine } from './text.ts'

/** 위에서부터 상태, 본문, 안내. 본문은 항상 밝다 */
export type GlassesView = { status: string; statusBright: boolean; body: string; next: string }

export const entryText = (e: Entry) => (e.count > 1 ? `${e.name} ${won(e.price)} x ${e.count} = ${won(e.price * e.count)}` : `${e.name} ${won(e.price)}`)
export const pagesOf = (c: Cart) => Math.max(1, Math.ceil(c.items.length / BODY_LINES))

/** waiting: 밀고 난 직후라 누르기를 받지 않는 동안 */
export function glassesView({ cart, phase, voice }: Flow, waiting: boolean): GlassesView {
  const sum = `합계 ${won(total(cart))}`
  const view = (status: string, body: string, next: string): GlassesView => ({ status, statusBright: true, body, next })

  if (phase.at === 'listen') return view(sum, '듣고 있습니다\n상품과 가격을 말하세요', '예: 우유 삼천이백 원 · 누르면 바로 끝')
  if (phase.at === 'think') return view(sum, '알아듣는 중입니다', ' ')
  if (phase.at === 'note') return view(sum, phase.text, voice === 'ready' ? '누르면 다시 말하기' : '밀면 목록')
  if (phase.at === 'choose') {
    const entry = phase.entries[phase.pick]
    const lines = [...phase.entries.map(entryText), '담지 않기'].map((t, i) => oneLine(`${i === phase.pick ? '>' : '  '} ${t}`))
    return view(entry ? `${sum} → ${won(total(cart) + entry.price * entry.count)}` : sum, lines.join('\n'),
      waiting ? '잠시만요' : entry ? '누르면 담기 · 밀면 다른 금액' : '누르면 담지 않고 닫기')
  }

  const start = voice === 'ready' ? '누르고 말하세요' : voice === 'loading' ? '음성 인식 준비 중' : '폰에서 적어 넣으세요'
  if (!cart.items.length) return view(sum, '아직 담은 것이 없습니다', start)
  const pages = pagesOf(cart)
  const page = Math.min(phase.page, pages - 1)
  // 방금 담은 것이 맨 위에 온다.
  const items = [...cart.items].reverse().slice(page * BODY_LINES, (page + 1) * BODY_LINES)
  return view(`${sum} · ${cart.items.length}가지`, items.map((i) => oneLine(entryText(i))).join('\n'), pages > 1 ? `${start} · ${page + 1}/${pages}장` : start)
}
