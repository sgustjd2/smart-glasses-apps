// 남긴 표시. 누른 시각과 종류만 담는다.
export const KINDS = ['질문', '중요', '고칠 것'] as const
/** 고를 수 있는 것. 마지막은 방금 남긴 것 지우기 */
export const UNDO = KINDS.length

export type Mark = { at: number; kind: number }
/** pick은 누르면 남길 종류이거나 UNDO */
export type State = { marks: Mark[]; pick: number }

/** 저장 공간과 목록이 끝없이 늘지 않게 오래된 것부터 버린다 */
export const MAX_MARKS = 500

export const emptyState = (): State => ({ marks: [], pick: 0 })

export function add(s: State, kind: number, at: number): State {
  return { ...s, marks: [...s.marks, { at, kind }].slice(-MAX_MARKS) }
}
export const undo = (s: State): State => ({ marks: s.marks.slice(0, -1), pick: 0 })
export const cycle = (s: State, step: 1 | -1): State => ({ ...s, pick: (s.pick + step + UNDO + 1) % (UNDO + 1) })
/** 누르기. 지우기를 골랐으면 마지막 것을 지우고, 아니면 고른 종류를 남긴다 */
export const tap = (s: State, at: number): State => (s.pick === UNDO ? undo(s) : add(s, s.pick, at))

export const counts = (s: State): number[] => KINDS.map((_, kind) => s.marks.filter((m) => m.kind === kind).length)

const two = (n: number) => String(n).padStart(2, '0')
export const timeText = (at: number) => `${two(new Date(at).getHours())}:${two(new Date(at).getMinutes())}`
export const dayText = (at: number) => `${new Date(at).getMonth() + 1}/${new Date(at).getDate()}`
/** 붙여 넣기 좋은 글. 오래된 것부터 */
export const copyText = (s: State) => s.marks.map((m) => `${dayText(m.at)} ${timeText(m.at)} ${KINDS[m.kind]}`).join('\n')

export function parseState(text: string): State {
  if (!text) return emptyState()
  try {
    const raw = JSON.parse(text) as Partial<State>
    const marks = (Array.isArray(raw.marks) ? raw.marks : []).filter((m) => Number.isFinite(m?.at) && KINDS[m.kind] !== undefined)
    return { marks: marks.slice(-MAX_MARKS), pick: KINDS[raw.pick ?? 0] === undefined ? 0 : raw.pick! }
  } catch {
    return emptyState()
  }
}
