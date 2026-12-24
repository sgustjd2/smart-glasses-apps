// 안경에 띄울 글을 만든다.
import type { Card } from './cards.ts'
import { BODY_LINES, NEXT_LINES } from './device.ts'
import type { Place } from './flow.ts'
import type { Song } from './songs.ts'
import { oneLine, rowsOf } from './text.ts'

/** 위에서부터 상태, 지금 부를 소절, 이어질 소절, 안내. body만 밝다 */
export type GlassesView = { status: string; body: string; next: string; hint: string }

const cut = (text: string) => { const rows = rowsOf(text); return rows.length > BODY_LINES ? [...rows.slice(0, BODY_LINES - 1), oneLine(rows.slice(BODY_LINES - 1).join(' '))] : rows }

export function glassesView(songs: Song[], p: Place, cards: Card[]): GlassesView {
  const n = songs.findIndex((x) => x.id === p.song)
  if (n < 0) return { status: '따라 부르기', body: '폰에서 가사를\n붙여넣으세요', next: ' ', hint: ' ' }
  const count = `${n + 1}/${songs.length}곡`
  const after = songs[n + 1]
  if (p.at === null) {
    return {
      status: oneLine(count),
      body: cut(songs[n].title).join('\n') || ' ',
      next: after ? oneLine(`다음 곡: ${after.title}`) : ' ',
      hint: '누르면 가사 · 밀면 다른 곡',
    }
  }
  const at = Math.min(p.at, cards.length - 1)
  const later: string[] = []
  // 소절 하나가 통째로 들어갈 때만 이어서 보여 준다.
  for (const { rows } of cards.slice(at + 1)) {
    if (later.length + rows.length > NEXT_LINES) break
    later.push(...rows)
  }
  const last = at === cards.length - 1
  if (last && after) later.push(oneLine(`다음 곡: ${after.title}`))
  const timed = cards[at].at !== null
  let hint = ' '
  if (last) hint = after ? '누르면 다음 곡' : '누르면 제목으로'
  else if (timed && p.zero === null) hint = at === 0 ? '이 소절이 시작될 때 누르기' : '멈춤 · 이 소절에서 누르면 이어서'
  else if (!timed && at === 0) hint = '누르면 다음 소절'
  return { status: oneLine([count, songs[n].title, cards[at].part].filter(Boolean).join(' · ')), body: cards[at].rows.join('\n'), next: later.join('\n') || ' ', hint }
}
