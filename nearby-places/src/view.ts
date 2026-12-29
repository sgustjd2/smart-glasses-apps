// 안경에 띄울 글을 만든다.
import { getTextWidth } from '@evenrealities/pretext'
import { type At, type Data, distanceText, type Found, KINDS, nearest } from './places.ts'
import type { Box, Layout, Pic } from './scene.ts'
import { oneLine } from './text.ts'

/** hint가 있으면 제목 대신 띄운다. focus는 밝게 보일 줄(없으면 모두), paragraph는 여러 줄로 넘기는 글 */
export type GlassesView = { status: string; body: string; hint: string; hintBright: boolean; focus?: number; paragraph?: boolean; layout?: Layout }

export const lineOf = (p: Found) => `${p.direction} ${distanceText(p.meters)} · ${p.customers ? '(손님용) ' : ''}${p.name}`

export type Input = { kind: number; data: Data | null; at: At | null; locating: boolean; error: string; age: number }

/** 마지막으로 받은 위치가 이보다 오래됐으면 지금 위치가 아니라고 알린다 */
export const STALE_MS = 60_000

// 1초마다 그리므로, 종류·자료·위치가 그대로면 4만 곳을 다시 훑지 않는다.
let last: { kind: number; data: Data; at: At; found: Found[] } | undefined
function top(data: Data, kind: number, at: At) {
  if (!last || last.kind !== kind || last.data !== data || last.at !== at) last = { kind, data, at, found: nearest(data, kind, at, 3) }
  return last.found
}

/** 상자 폭에 맞게 자른다 */
const fitIn = (text: string, width: number) => {
  const line = oneLine(text)
  if (getTextWidth(line) <= width) return line
  const chars = [...line]
  while (chars.length && getTextWidth(`${chars.join('')}…`) > width) chars.pop()
  return `${chars.join('').trimEnd()}…`
}

/** 긴 이름은 두 줄에 나눠 적고, 그래도 넘치면 자른다 */
function twoLines(text: string, width: number): string {
  const chars = [...oneLine(text)]
  let n = 0
  while (n < chars.length && getTextWidth(chars.slice(0, n + 1).join('')) <= width) n++
  const rest = chars.slice(n).join('').trim()
  return rest ? `${chars.slice(0, n).join('').trimEnd()}\n${fitIn(rest, width)}` : chars.join('')
}

/** '북'을 적은 방위판에 점을 찍는다. 화살표는 바라보는 방향으로 오해할 수 있어 쓰지 않는다 */
const BEARINGS = ['북', '북동', '동', '남동', '남', '남서', '서', '북서']
function compass(p: Found): Pic['ops'] {
  const angle = (BEARINGS.indexOf(p.direction) * Math.PI) / 4
  const [, number, unit] = distanceText(p.meters).match(/^([\d.]+)(.*)$/)!
  return [
    ['circle', 60, 74, 48, '#666', false],
    ['rect', 46, 12, 28, 28, '#000', true, 0],
    ['text', '북', 60, 34, 24, '#fff', 'center'],
    ['circle', 60 + 48 * Math.sin(angle), 74 - 48 * Math.cos(angle), 11],
    ['text', p.direction, 60, 86, 32, '#fff', 'center'],
    ['run', 130, 96, [[number, 68], [unit, 30]], 156],
  ]
}

/** 가장 가까운 곳은 방위판과 큰 거리로, 나머지 두 곳은 아래에 한 줄씩 */
function sceneOf(kind: number, title: string, bright: boolean, found: Found[]): Layout {
  const [first, ...rest] = found
  return {
    key: `${kind}|${first.name}|${first.customers}`,
    boxes: [
      { x: 8, y: 4, w: 560, h: 35, text: title, color: bright ? 4 : 2 },
      { x: 300, y: 80, w: 272, h: 72, text: twoLines(`${first.customers ? '(손님용) ' : ''}${first.name}`, 254), border: 1 },
      ...[0, 1].map((n): Box => ({ x: 8, y: 196 + n * 44, w: 560, h: 35, text: rest[n] ? fitIn(lineOf(rest[n]), 548) : ' ', color: 2 })),
    ],
    pics: [{ x: 8, y: 48, w: 288, h: 136, ops: compass(first) }],
  }
}

export function glassesView({ kind, data, at, locating, error, age }: Input): GlassesView {
  const status = `${KINDS[kind].name} ${kind + 1}/${KINDS.length} · 직선거리`
  const view = (body: string, hint: string, hintBright = false, focus?: number): GlassesView => ({ status, body, hint: oneLine(hint) || ' ', hintBright, focus })
  if (!data) return view(error || '장소 자료를 읽는 중입니다', error ? '누르면 다시 읽기' : ' ')
  if (!at) return view(locating ? '위치를 받는 중입니다' : '위치를 받지 못했습니다', locating ? ' ' : '누르면 다시 받기')
  const found = top(data, kind, at)
  const body = found.length ? found.map((p) => oneLine(lineOf(p))).join('\n') : '2km 안에 지도에 등록된\n곳이 없습니다\n국내 자료만 있습니다'
  // 새 위치를 받지 못했거나 갱신이 멈춰 있었으면 앞에서 받은 위치로 보여 주고 그렇다고 알린다.
  const old = !!error || age >= STALE_MS
  const result = view(body, old ? `${KINDS[kind].name} · 예전 위치 · 누르면 다시` : ' ', old, found.length ? 0 : undefined)
  return found.length ? { ...result, layout: sceneOf(kind, old ? result.hint : status, old, found) } : result
}

export const move = (kind: number, step: number) => (kind + step + KINDS.length) % KINDS.length
