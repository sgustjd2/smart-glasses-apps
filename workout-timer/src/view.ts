// 안경에 띄울 글을 만든다.
import { getTextWidth } from '@evenrealities/pretext'
import type { Box, Layout } from './scene.ts'
import { elapsed, phase, position, PRESETS, segments, type Segment, type State, totalMs } from './timer.ts'
import { oneLine } from './text.ts'

/** hint가 있으면 제목 대신 띄운다. focus는 밝게 보일 줄(없으면 모두), paragraph는 여러 줄로 넘기는 글 */
export type GlassesView = { status: string; body: string; hint: string; hintBright: boolean; focus?: number; paragraph?: boolean; layout?: Layout }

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

/** 상자 폭에 맞게 자른다 */
const fitIn = (text: string, width: number) => {
  const line = oneLine(text)
  if (getTextWidth(line) <= width) return line
  const chars = [...line.replace(/…$/, '')]
  while (chars.length && getTextWidth(`${chars.join('')}…`) > width) chars.pop()
  return `${chars.join('').trimEnd()}…`
}

/** 세트 칸. 끝낸 세트는 ●, 운동 중인 세트는 ◎, 남은 세트는 ○ */
const setCells = (sets: number, done: number, current: number) =>
  Array.from({ length: sets }, (_, i) => (i < done ? '●' : i === current ? '◎' : '○')).join(' ')

/** 위에 운동 이름, 가운데 테두리 상자에 지금 할 일과 남은 시간. 테두리는 움직이지 않는다 */
function sceneOf(title: string, cells: string, card: [string, string], next: string, help: string, bright: boolean, like?: string): Layout {
  // 상자 글은 왼쪽부터 쓰므로, 짧은 줄은 빈칸을 넣어 가운데에 둔다. like가 있으면 그 글의 폭으로 자리를 정해 초가 바뀌어도 흔들리지 않는다.
  const middle = (text: string, like = text) => {
    const line = fitIn(text, 340)
    return ' '.repeat(Math.max(0, Math.floor((340 - getTextWidth(like)) / 2 / getTextWidth(' ')))) + line
  }
  // 위치와 폭이 바뀌면 페이지를 다시 만들게 되므로 고정한다.
  const centered = (y: number, text: string, color: number): Box => ({ x: 108, y, w: 360, h: 35, text: middle(text) || ' ', color })
  return {
    key: 'timer',
    boxes: [
      { x: 8, y: 6, w: 560, h: 35, text: fitIn(title, 544), color: bright ? 4 : 2 },
      centered(54, cells, 4),
      { x: 108, y: 100, w: 360, h: 72, text: `${middle(card[0], like)}\n${middle(card[1])}`, border: 2 },
      centered(188, next, 2),
      centered(236, help, 4),
    ],
  }
}

export function glassesView(s: State, now: number): GlassesView {
  const preset = PRESETS[s.preset]
  const list = segments(preset)
  const state = phase(s, now)
  const view = (status: string, body: string[], hintBright = false): GlassesView =>
    ({ status: oneLine(status), body: body.map(oneLine).join('\n'), hint: ' ', hintBright, focus: 0 })

  const sets = (done: number, current: number) => (preset.sets > 1 ? setCells(preset.sets, done, current) : '')
  const total = `모두 ${clock(totalMs(list))}`
  if (state === 'idle') {
    const title = `운동 타이머 ${s.preset + 1}/${PRESETS.length}`
    return { ...view(title, [preset.name, planText(s.preset), total]), layout: sceneOf(title, sets(0, -1), [preset.name, total], planText(s.preset), '', false) }
  }
  if (state === 'finished') return { ...view(preset.name, ['끝났습니다', total], true), layout: sceneOf(preset.name, sets(preset.sets, -1), ['끝났습니다', total], '', '', true) }

  const at = position(list, elapsed(s, now))
  const segment = list[at.index]
  const count = preset.sets > 1 ? ` · ${segment.set}/${preset.sets} 세트` : ''
  // 쉬는 동안에는 방금 세트까지 끝낸 것이다.
  const cells = sets(segment.kind === 'rest' ? segment.set : segment.set - 1, segment.kind === 'work' ? segment.set - 1 : -1)
  const body = [`${NAMES[segment.kind]} ${clock(at.left)}`, bar(at.left, segment.ms), nextText(list[at.index + 1])]
  const like = `${NAMES[segment.kind]} ${clock(segment.ms)}`
  // 그만하는 조작은 되돌릴 수 없어 멈췄을 때 알려 준다.
  if (state === 'paused') {
    const title = `일시정지 · ${preset.name}${count}`
    const help = '누르면 계속 · 밀면 그만'
    return { ...view(title, [body[0], body[2], help], true), layout: sceneOf(title, cells, [body[0], body[1]], body[2], help, true, like) }
  }
  const title = `${preset.name}${count}`
  return { ...view(title, body), layout: sceneOf(title, cells, [body[0], body[1]], body[2], '', false, like) }
}
