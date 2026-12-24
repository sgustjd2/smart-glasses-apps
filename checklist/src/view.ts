// 안경에 띄울 글을 만든다.
import { BODY_LINES } from './device.ts'
import { placeOf } from './flow.ts'
import type { Entry, List } from './lists.ts'
import { amountOf, priceOf, totalOf, won } from './price.ts'
import { oneLine, pagesOf } from './text.ts'

/** 위에서부터 상태, 앞의 것, 지금 챙길 것, 그다음 것들, 안내. body는 밝고, 안내는 예산을 넘었을 때만 밝다 */
export type GlassesView = { status: string; before: string; body: string; next: string; hint: string; hintBright: boolean }

/** 개수를 곱한 것은 계산한 금액도 보여 준다 */
const row = (e: Entry) => `${e.done ? '■' : '□'} ${e.text}${(priceOf(e.text)?.count ?? 1) > 1 ? ` = ${won(amountOf(e.text)!)}` : ''}`

function money(list: List): { text: string; sum: string; over: boolean } | null {
  const total = totalOf(list.items)
  if (!total) return null
  const over = list.budget ? total.picked - list.budget : 0
  const missing = total.missing ? ` · 가격 없음 ${total.missing}개` : ''
  return {
    text: `담음 ${won(total.picked)} · ${over > 0 ? `예산 ${won(over)} 넘음` : `모두 ${won(total.all)}`}${missing}`,
    sum: `합계 ${won(total.all)}${missing}`,
    over: over > 0,
  }
}

export function glassesView(list: List | null, at: number | null): GlassesView {
  if (!list?.items.length) return { status: '챙길 것 확인', before: ' ', body: '폰에서 챙길 것을\n담으세요', next: ' ', hint: ' ', hintBright: false }
  const { items } = list
  const done = items.filter((e) => e.done).length
  const i = placeOf(items, at)
  const cost = money(list)
  const count = `${done}/${items.length}`
  if (i >= items.length) return { status: oneLine(`${count} · ${list.name}`), before: oneLine(row(items[items.length - 1])), body: `모두 챙겼습니다${cost ? `\n${cost.sum}` : ''}`, next: ' ', hint: oneLine(cost?.over ? cost.text : '위로 밀면 다시 보기'), hintBright: !!cost?.over }
  const now = items[i]
  // 두 줄을 넘으면 두 줄까지만 보여 준다. 상자를 넘은 글은 스크롤되어 밀기와 섞인다.
  const pages = pagesOf(row(now))
  const lines = pages[0].split('\n')
  if (pages.length > 1) lines[BODY_LINES - 1] = oneLine(`${lines[BODY_LINES - 1]}${pages[1]}`)
  // 아래로 밀면 나올 차례대로 보여 준다.
  const later = [...items.slice(i + 1), ...items.slice(0, i)].filter((e) => !e.done).slice(0, BODY_LINES)
  return {
    status: oneLine([count, list.name, now.group].filter(Boolean).join(' · ')),
    before: i > 0 ? oneLine(row(items[i - 1])) : ' ',
    body: lines.join('\n'),
    next: later.map((e) => oneLine(row(e))).join('\n') || ' ',
    hint: oneLine([now.done ? '누르면 되돌리기' : cost ? '' : '누르면 챙김', cost?.text].filter(Boolean).join(' · ')),
    hintBright: !!cost?.over,
  }
}
