// 운동 순서와 시간 계산. 남은 시간은 항상 시작한 시각과의 차이로 구한다.

export type Kind = 'ready' | 'work' | 'rest'
export type Segment = { kind: Kind; ms: number; set: number }
export type Preset = { id: string; name: string; work: number; rest: number; sets: number }

/** work와 rest는 초. work가 0이면 쉬는 시간만 한 번 잰다 */
export const PRESETS: Preset[] = [
  { id: 'tabata', name: '타바타', work: 20, rest: 10, sets: 8 },
  { id: '30-30', name: '30초·30초', work: 30, rest: 30, sets: 10 },
  { id: '40-20', name: '40초·20초', work: 40, rest: 20, sets: 8 },
  { id: '60-60', name: '1분·1분', work: 60, rest: 60, sets: 5 },
  { id: 'rest-60', name: '휴식 60초', work: 0, rest: 60, sets: 1 },
  { id: 'rest-90', name: '휴식 90초', work: 0, rest: 90, sets: 1 },
]
const READY_SECONDS = 5

export function segments({ work, rest, sets }: Preset): Segment[] {
  if (!work) return [{ kind: 'rest', ms: rest * 1000, set: 1 }]
  const list: Segment[] = [{ kind: 'ready', ms: READY_SECONDS * 1000, set: 1 }]
  for (let set = 1; set <= sets; set++) {
    list.push({ kind: 'work', ms: work * 1000, set })
    if (set < sets) list.push({ kind: 'rest', ms: rest * 1000, set })
  }
  return list
}

export const totalMs = (list: Segment[]) => list.reduce((sum, s) => sum + s.ms, 0)

/** startedAt이 null이면 멈춘 상태. done은 그때까지 흐른 시간 */
export type State = { preset: number; startedAt: number | null; done: number }
export const idle = (preset: number): State => ({ preset, startedAt: null, done: 0 })

/** 끝난 뒤 이만큼 지나면 지난 운동은 잊고 처음 화면을 연다 */
const KEEP_FINISHED_MS = 60 * 60_000

export const stateText = (s: State) => JSON.stringify({ id: PRESETS[s.preset].id, startedAt: s.startedAt, done: s.done })

/** 저장한 글에서 되살린다. 시각을 저장하므로 꺼져 있던 동안의 시간도 흐른 것이 된다 */
export function parseState(raw: string, now: number): State {
  let saved: { id?: unknown; startedAt?: unknown; done?: unknown } = { id: raw }
  try { saved = JSON.parse(raw) ?? {} } catch { /* 예전에는 고른 운동의 이름만 저장했다 */ }
  const state = idle(Math.max(0, PRESETS.findIndex((p) => p.id === saved.id)))
  const { startedAt, done } = saved
  if (typeof done !== 'number' || !(done >= 0) || (startedAt !== null && typeof startedAt !== 'number')) return state
  const restored = { ...state, startedAt, done }
  return elapsed(restored, now) > totalMs(segments(PRESETS[state.preset])) + KEEP_FINISHED_MS ? state : restored
}

export const elapsed = (s: State, now: number) => s.done + (s.startedAt === null ? 0 : now - s.startedAt)
export const phase = (s: State, now: number): 'idle' | 'running' | 'paused' | 'finished' => {
  if (s.startedAt === null && s.done === 0) return 'idle'
  if (elapsed(s, now) >= totalMs(segments(PRESETS[s.preset]))) return 'finished'
  return s.startedAt === null ? 'paused' : 'running'
}

/** 지금 구간의 번호, 그 구간이 시작한 때, 남은 시간. 다 끝났으면 마지막 구간에 남은 시간 0 */
export function position(list: Segment[], ms: number) {
  let start = 0
  for (let i = 0; i < list.length; i++) {
    if (ms < start + list[i].ms) return { index: i, start, left: start + list[i].ms - ms }
    start += list[i].ms
  }
  const last = list.length - 1
  return { index: last, start: start - list[last].ms, left: 0 }
}

export type Action = 'tap' | 'next' | 'prev'

/** 안경과 폰의 조작. 시작 전에 밀면 고르고, 멈췄을 때 밀면 그만둔다 */
export function act(s: State, action: Action, now: number): State {
  const step = action === 'prev' ? -1 : 1
  switch (phase(s, now)) {
    case 'idle':
      if (action === 'tap') return { ...s, startedAt: now }
      return idle((s.preset + step + PRESETS.length) % PRESETS.length)
    case 'finished':
      return idle(s.preset)
    case 'paused':
      return action === 'tap' ? { ...s, startedAt: now } : idle(s.preset)
    case 'running': {
      if (action === 'tap') return { ...s, startedAt: null, done: Math.max(1, elapsed(s, now)) }
      const list = segments(PRESETS[s.preset])
      const at = position(list, elapsed(s, now))
      // 위로 밀면 이 구간의 처음으로, 막 시작했으면 앞 구간으로 간다.
      const to = action === 'next' ? at.start + list[at.index].ms
        : elapsed(s, now) - at.start > 2000 || at.index === 0 ? at.start : at.start - list[at.index - 1].ms
      return { ...s, startedAt: now, done: to }
    }
  }
}
