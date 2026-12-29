// 안경에 띄울 글과 약도를 정한다.
import { BODY_LINES, lineWidth, MAP_GAP, MAP_WIDTH, ROW_X, SCREEN_WIDTH } from './device.ts'
import type { MapView } from './map.ts'
import { BLANK } from './plan.ts'
import { oneLine, wrap } from './text.ts'
import type { AppState, Exhibit } from './tour.ts'

/** status 순번과 층, title 전시 이름, body 설명, hint 다음 전시. map이 있으면 왼쪽에 약도, 오른쪽에 이름과 설명을 둔다. pages 설명의 장 수 */
export type GlassesView = { status: string; title: string; body: string; hint: string; pages: number; map?: MapView; bar?: string }

const WIDE = lineWidth(SCREEN_WIDTH - ROW_X * 2)
const BESIDE_MAP = lineWidth(SCREEN_WIDTH - ROW_X * 2 - MAP_WIDTH - MAP_GAP)

/** 진행 막대. 안경 글꼴에 있는 선 글자만 쓴다 */
const barOf = (done: number, total: number) => { const n = Math.round((Math.min(done, total) / total) * 16); return '━'.repeat(n) + '─'.repeat(16 - n) }

export function mapOf(s: AppState, list: Exhibit[], index: number): MapView | undefined {
  const now = list[index]
  const point = s.points[now.key]
  if (!point) return undefined
  const same = list.filter((x) => x.area === now.area && x !== now && s.points[x.key])
  const after = list[index + 1]
  const next = after && same.includes(after) ? after : null
  return {
    area: now.area, plan: s.plans[now.area] ?? BLANK, now: { ...point, no: now.no },
    next: next && { ...s.points[next.key], no: next.no }, others: same.filter((x) => x !== next).map((x) => s.points[x.key]),
  }
}

/** useMap이 false면 글만 보여 준다. 그림을 보내지 못했을 때 쓴다 */
export function glassesView(s: AppState, list: Exhibit[], page: number, useMap = true): GlassesView {
  if (!list.length) return { status: '전시관 안내', title: '폰에서 전시 정보를', body: '붙여넣으세요', hint: ' ', pages: 1 }
  const index = Math.min(s.index, list.length - 1)
  const now = list[index]
  const map = useMap ? mapOf(s, list, index) : undefined
  const width = map ? BESIDE_MAP : WIDE
  const lines = now.text.split('\n').flatMap((l) => wrap(l, width))
  const pages = Math.max(1, Math.ceil(lines.length / BODY_LINES))
  const at = page % pages
  // 전시 이름은 장을 넘겨도 남는다.
  const title = oneLine(`${now.no}. ${now.title}`, width)
  const body = lines.slice(at * BODY_LINES, (at + 1) * BODY_LINES).join('\n') || ' '
  const status = [`${index + 1}/${list.length}`, now.area, pages > 1 ? `${at + 1}/${pages}장` : ''].filter(Boolean).join(' · ')
  const after = list[index + 1]
  const hint = after ? `다음: ${after.area !== now.area ? `${after.area} ` : ''}${after.no}. ${after.title}` : '마지막 전시'
  return { status: oneLine(status, WIDE), title, body, hint: oneLine(hint, WIDE), pages, map, bar: barOf(index + 1, list.length) }
}
