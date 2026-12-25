// 안경에 띄울 글과 약도를 정한다.
import { BODY_LINES, lineWidth, MAP_GAP, MAP_WIDTH, SCREEN_WIDTH } from './device.ts'
import type { MapView } from './map.ts'
import { BLANK } from './plan.ts'
import { oneLine, wrap } from './text.ts'
import type { AppState, Exhibit } from './tour.ts'

/** map이 있으면 왼쪽에 약도, 오른쪽에 본문을 둔다. pages 본문의 장 수 */
export type GlassesView = { status: string; body: string; hint: string; pages: number; map?: MapView }

const WIDE = lineWidth(SCREEN_WIDTH)
const BESIDE_MAP = lineWidth(SCREEN_WIDTH - MAP_WIDTH - MAP_GAP)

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
  if (!list.length) return { status: '전시관 안내', body: '폰에서 전시 정보를\n붙여넣으세요', hint: ' ', pages: 1 }
  const index = Math.min(s.index, list.length - 1)
  const now = list[index]
  const map = useMap ? mapOf(s, list, index) : undefined
  const width = map ? BESIDE_MAP : WIDE
  // 제목은 장을 넘겨도 맨 위에 남긴다.
  const room = BODY_LINES - 1
  const lines = now.text.split('\n').flatMap((l) => wrap(l, width))
  const pages = Math.max(1, Math.ceil(lines.length / room))
  const at = page % pages
  const body = [oneLine(`${now.no}. ${now.title}`, width), ...lines.slice(at * room, (at + 1) * room)].join('\n')
  const status = [`${index + 1}/${list.length}`, now.area, pages > 1 ? `${at + 1}/${pages}장` : ''].filter(Boolean).join(' · ')
  const after = list[index + 1]
  const hint = [pages > 1 ? (at < pages - 1 ? '누르면 이어서' : '누르면 처음부터') : '',
    after ? `다음: ${after.area !== now.area ? `${after.area} ` : ''}${after.no}. ${after.title}` : '마지막 전시'].filter(Boolean).join(' · ')
  return { status: oneLine(status, WIDE), body, hint: oneLine(hint, WIDE), pages, map }
}
