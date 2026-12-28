// 안경에 띄울 글을 만든다.
import { type At, type Data, distanceText, type Found, KINDS, nearest } from './places.ts'
import { oneLine } from './text.ts'

/** hint가 있으면 제목 대신 띄운다. focus는 밝게 보일 줄(없으면 모두), paragraph는 여러 줄로 넘기는 글 */
export type GlassesView = { status: string; body: string; hint: string; hintBright: boolean; focus?: number; paragraph?: boolean }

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

export function glassesView({ kind, data, at, locating, error, age }: Input): GlassesView {
  const status = `${KINDS[kind].name} ${kind + 1}/${KINDS.length} · 직선거리`
  const view = (body: string, hint: string, hintBright = false, focus?: number): GlassesView => ({ status, body, hint: oneLine(hint) || ' ', hintBright, focus })
  if (!data) return view(error || '장소 자료를 읽는 중입니다', error ? '누르면 다시 읽기' : ' ')
  if (!at) return view(locating ? '위치를 받는 중입니다' : '위치를 받지 못했습니다', locating ? ' ' : '누르면 다시 받기')
  const found = top(data, kind, at)
  const body = found.length ? found.map((p) => oneLine(lineOf(p))).join('\n') : '2km 안에 지도에 등록된\n곳이 없습니다\n국내 자료만 있습니다'
  // 새 위치를 받지 못했거나 갱신이 멈춰 있었으면 앞에서 받은 위치로 보여 주고 그렇다고 알린다.
  return error || age >= STALE_MS ? view(body, `${KINDS[kind].name} · 예전 위치 · 누르면 다시`, true, found.length ? 0 : undefined) : view(body, ' ', false, found.length ? 0 : undefined)
}

export const move = (kind: number, step: number) => (kind + step + KINDS.length) % KINDS.length
