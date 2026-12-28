// 안경에 띄울 글을 만든다.
import { elapsed, phase, position, PRESETS, segments, type Segment, type State, totalMs } from './timer.ts'
import { oneLine } from './text.ts'

/** hint가 있으면 제목 대신 띄운다. focus는 밝게 보일 줄(없으면 모두), paragraph는 여러 줄로 넘기는 글 */
export type GlassesView = { status: string; body: string; hint: string; hintBright: boolean; focus?: number; paragraph?: boolean }

const NAMES = { ready: '준비', work: '운동', rest: '휴식' } as const
const BAR = 16

export function clock(ms: number): string {
  const s = Math.ceil(ms / 1000)
  return s < 60 ? `${s}초` : `${Math.floor(s / 60)}분${s % 60 ? ` ${s % 60}초` : ''}`
}

export const planText = (i: number) => {
  const p = PRESETS[i]
  return p.work ? `운동 ${clock(p.work * 1000)} · 휴식 ${clock(p.rest * 1000)} · ${p.sets}세트` : '세트 사이 휴식'
}

const bar = (left: number, total: number) => { const n = Math.ceil((left / total) * BAR); return '━'.repeat(n) + '─'.repeat(BAR - n) }
const nextText = (s: Segment | undefined) => (s ? `다음: ${NAMES[s.kind]} ${clock(s.ms)}` : '마지막 구간')

export function glassesView(s: State, now: number): GlassesView {
  const preset = PRESETS[s.preset]
  const list = segments(preset)
  const state = phase(s, now)
  const view = (status: string, body: string[], hintBright = false): GlassesView =>
    ({ status: oneLine(status), body: body.map(oneLine).join('\n'), hint: ' ', hintBright, focus: 0 })

  if (state === 'idle') return view(`운동 타이머 ${s.preset + 1}/${PRESETS.length}`, [preset.name, planText(s.preset), `모두 ${clock(totalMs(list))}`])
  if (state === 'finished') return view(preset.name, ['끝났습니다', `모두 ${clock(totalMs(list))}`], true)

  const at = position(list, elapsed(s, now))
  const segment = list[at.index]
  const sets = preset.sets > 1 ? ` · ${segment.set}/${preset.sets} 세트` : ''
  const body = [`${NAMES[segment.kind]} ${clock(at.left)}`, bar(at.left, segment.ms), nextText(list[at.index + 1])]
  // 그만하는 조작은 되돌릴 수 없어 멈췄을 때 알려 준다.
  if (state === 'paused') return view(`일시정지 · ${preset.name}${sets}`, [body[0], body[2], '누르면 계속 · 밀면 그만'], true)
  return view(`${preset.name}${sets}`, body)
}
