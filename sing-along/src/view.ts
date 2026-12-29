// 안경에 띄울 글을 만든다.
import type { Card } from './cards.ts'
import { BODY_LINES, NEXT_LINES } from './device.ts'
import type { Place } from './flow.ts'
import type { Song } from './songs.ts'
import { oneLine, rowsOf } from './text.ts'

/** 위에서부터 상태, 지금 부를 소절, 이어질 소절. hint가 있으면 상태 대신 띄운다. body만 밝다 */
export type GlassesView = { status: string; body: string; next: string; hint: string; bar?: string; frame?: boolean }

/** 진행 막대. 안경 글꼴에 있는 선 글자만 쓴다 */
const barOf = (done: number, total: number) => { const n = Math.round((Math.min(done, total) / total) * 16); return '━'.repeat(n) + '─'.repeat(16 - n) }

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
      hint: ' ',
      frame: true,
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
  // 박자에 맞춰 기다리는 중인 것만 알린다. 상태 자리에 띄우므로 곡 순번을 함께 적는다.
  const waiting = cards[at].at !== null && !last && p.zero === null
  const hint = waiting ? `${count} · ${at === 0 ? '이 소절이 시작될 때 누르기' : '멈춤 · 누르면 이어서'}` : ' '
  return { status: oneLine([`${count} ${songs[n].title}`, cards[at].part].filter(Boolean).join(' · ')), body: cards[at].rows.join('\n'), next: later.join('\n') || ' ', hint, frame: true, bar: barOf(at + 1, cards.length) }
}
