// 안경에 띄울 글을 만든다.
import { BODY_LINES } from './device.ts'
import { placeOf } from './flow.ts'
import type { Entry, List } from './lists.ts'
import { oneLine, pagesOf } from './text.ts'

/** 위에서부터 상태, 앞의 것, 지금 챙길 것, 그다음 것들, 안내. body만 밝다 */
export type GlassesView = { status: string; before: string; body: string; next: string; hint: string }

const row = (e: Entry) => `${e.done ? '■' : '□'} ${e.text}`

export function glassesView(list: List | null, at: number | null): GlassesView {
  if (!list?.items.length) return { status: '챙길 것 확인', before: ' ', body: '폰에서 챙길 것을\n담으세요', next: ' ', hint: ' ' }
  const { items } = list
  const done = items.filter((e) => e.done).length
  const i = placeOf(items, at)
  const count = `${done}/${items.length}`
  if (i >= items.length) return { status: oneLine(`${count} · ${list.name}`), before: oneLine(row(items[items.length - 1])), body: '모두 챙겼습니다', next: ' ', hint: '위로 밀면 다시 보기' }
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
    hint: now.done ? '누르면 되돌리기' : '누르면 챙김',
  }
}
