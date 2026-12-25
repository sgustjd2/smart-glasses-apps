// 회의를 진행하는 규칙

/** ms 정해 둔 시간. 없으면 null */
export type Item = { text: string; ms: number | null }
/** 녹음의 몇 초째에 무슨 일이 있었는지. agenda 안건이 바뀜, mark 중요 표시, gap 녹음이 끊김 */
export type Note = { sec: number; kind: 'agenda' | 'mark' | 'gap'; text: string }
/** at 지금 안건. 안건 수와 같으면 끝내기 화면. since 이 안건을 보기 시작한 때, spent 안건마다 쓴 시간. recorded 서버에 녹음이 들어갔는지. ended 끝내고 서버에 알리는 중 */
export type Run = { id: string; items: Item[]; startedAt: number; at: number; since: number; spent: number[]; notes: Note[]; recorded: boolean; ended: boolean }
export type AppState = { agenda: string; run: Run | null }
export const EMPTY: AppState = { agenda: '', run: null }

/** 서버가 정리하는 회의. heardAt 마지막으로 녹음을 받은 때 */
export type Stage = 'recording' | 'waiting' | 'transcribing' | 'summarizing' | 'done' | 'failed'
export type Meeting = { id: string; stage: Stage; title: string; summary: string; error: string; size: number; heardAt: number }

export function parseState(raw: string): AppState {
  if (!raw) return EMPTY
  const v = JSON.parse(raw) as AppState
  if (typeof v?.agenda !== 'string') throw new Error('저장된 내용을 읽을 수 없음')
  return { agenda: v.agenda, run: v.run ?? null }
}

/** 한 줄에 하나. '강의 일정 10분'처럼 시간을 붙일 수 있다 */
export function parseAgenda(raw: string): Item[] {
  return raw.split('\n').map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim()).filter(Boolean).map((line) => {
    const m = line.match(/^(.*?)[\s(]*(\d{1,3})\s*분\)?$/)
    return m?.[1] && Number(m[2]) ? { text: m[1], ms: Number(m[2]) * 60_000 } : { text: line, ms: null }
  })
}

const two = (n: number) => String(n).padStart(2, '0')
export function startRun(agenda: string, now: number): Run {
  const items = parseAgenda(agenda)
  const d = new Date(now)
  const id = `${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}`
  return { id, items: items.length ? items : [{ text: '회의', ms: null }], startedAt: now, at: 0, since: now, spent: [], notes: items.length ? [{ sec: 0, kind: 'agenda', text: items[0].text }] : [], recorded: false, ended: false }
}

/** 다른 안건으로 옮긴다. 마지막 안건 다음은 끝내기 화면이고, 그동안의 시간은 마지막 안건에 넣는다 */
export function goTo(r: Run, to: number, now: number, sec: number): Run {
  const at = Math.min(r.items.length, Math.max(0, to))
  if (at === r.at) return r
  const last = r.items.length - 1
  const [from, dest] = [Math.min(r.at, last), Math.min(at, last)]
  if (from === dest) return { ...r, at }
  const spent = r.items.map((_, i) => (r.spent[i] ?? 0) + (i === from ? now - r.since : 0))
  return { ...r, at, spent, since: now, notes: [...r.notes, { sec, kind: 'agenda', text: r.items[dest].text }] }
}
export const addNote = (r: Run, note: Note): Run => ({ ...r, notes: [...r.notes, note] })
export function usedMs(r: Run, now: number): number {
  const i = Math.min(r.at, r.items.length - 1)
  return (r.spent[i] ?? 0) + now - r.since
}
