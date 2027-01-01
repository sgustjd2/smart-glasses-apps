// 안경에 띄울 글을 만든다. 손을 내린 채 쓰므로 조작이 없으면 화면을 비운다.
import { counts, KINDS, type State, timeText, UNDO } from './mark.ts'
import { oneLine } from './text.ts'

/** 마지막 조작 뒤 화면을 비우기까지 */
export const AWAKE_MS = 10_000

export type GlassesView = { title: string; body: string; note: string }

export function glassesView(s: State, now: number, touchedAt: number, said: string): GlassesView {
  if (now - touchedAt >= AWAKE_MS) return { title: ' ', body: ' ', note: ' ' }
  const last = s.marks.at(-1)
  const body = s.pick !== UNDO ? `누르면 남김 · ${KINDS[s.pick]}` : last ? `누르면 지움 · ${timeText(last.at)} ${KINDS[last.kind]}` : '지울 것이 없습니다'
  const note = counts(s).map((n, i) => `${KINDS[i]} ${n}`).join(' · ')
  return { title: oneLine(said || '순간 표시'), body: oneLine(body), note: oneLine(note) }
}
