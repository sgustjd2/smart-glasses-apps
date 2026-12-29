// 안경에 띄울 글을 만든다. 한 장은 대여소 하나다.
import { getTextWidth } from '@evenrealities/pretext'
import type { Station } from './bikes.ts'
import type { Layout, Pic } from './scene.ts'
import { oneLine } from './text.ts'

/** 받은 자전거 수. at은 내 서버가 서울시에서 받은 때 */
export type Board = { at: number; counts: Map<string, number | null> }
/** hint가 있으면 제목 대신 띄운다. focus는 밝게 보일 줄(없으면 모두), paragraph는 여러 줄로 넘기는 글 */
export type GlassesView = { status: string; body: string; hint: string; hintBright: boolean; focus?: number; paragraph?: boolean; layout?: Layout }

/** 이보다 오래된 정보는 오래됐다고 밝게 알린다 */
export const OLD_MS = 180_000

const clock = (at: number) => { const d = new Date(at); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }
/** 아직 받지 않았으면 undefined, 받았는데 없거나 모르면 null */
export const bikesText = (bikes: number | null | undefined) => (bikes === undefined ? '받는 중' : bikes === null ? '정보 없음' : `자전거 ${bikes}대`)

/** 상자 폭에 맞게 자른다 */
const fitIn = (text: string, width: number) => {
  const line = oneLine(text)
  if (getTextWidth(line) <= width) return line
  const chars = [...line.replace(/…$/, '')]
  while (chars.length && getTextWidth(`${chars.join('')}…`) > width) chars.pop()
  return `${chars.join('')}…`
}

/** 남은 대수를 크게. 모르는 것과 0대는 다르게 그린다 */
function countPic(bikes: number | null | undefined): Pic {
  const ops: Pic['ops'] = typeof bikes === 'number'
    ? [['text', `${bikes}`, 196, 106, bikes > 99 ? 96 : 120, '#fff', 'right', 196], ['text', '대', 204, 106, 36]]
    : [['text', bikesText(bikes), 144, 80, 48, '#fff', 'center']]
  return { x: 144, y: 96, w: 288, h: 140, ops: [...ops, ['text', '남은 자전거', 144, 134, 24, '#999', 'center']] }
}

/** 위에서부터 알림, 대여소 이름, 큰 대수, 다음 대여소. 옆에는 거리 */
function sceneOf(stations: Station[], i: number, counts: Board['counts'], dist: number | undefined, title: string, bright: boolean): Layout {
  const boxes: Layout['boxes'] = [
    { x: 8, y: 4, w: 560, h: 35, text: fitIn(title, 548), color: bright ? 4 : 2 },
    { x: 8, y: 44, w: 560, h: 45, text: fitIn(stations[i].name, 540), border: 1 },
    { x: 444, y: 134, w: 128, h: 62, text: dist === undefined ? ' ' : `거리\n${dist}m`, color: 2 },
  ]
  if (stations.length > 1) {
    const next = stations[(i + 1) % stations.length]
    const count = bikesText(counts.get(next.id))
    boxes.push({ x: 8, y: 240, w: 560, h: 45, text: `다음 · ${fitIn(next.name, 528 - getTextWidth(`다음 ·  · ${count}`))} · ${count}`, color: 2, border: 1 })
  }
  return { key: `bike|${stations[i].id}`, boxes, pics: [countPic(counts.get(stations[i].id))] }
}

type Input = {
  stations: Station[]; id: string | null; dists: Map<string, number>; board: Board | null
  now: number; error: string; paused: boolean; locating: boolean
}

export function glassesView({ stations, id, dists, board, now, error, paused, locating }: Input): GlassesView {
  const i = stations.findIndex((s) => s.id === id)
  if (i < 0 && error) return { status: '자전거 대여소', body: oneLine(error), hint: '누르면 다시 받기', hintBright: false }
  if (i < 0) return { status: '자전거 대여소', body: locating ? '가까운 대여소를\n찾는 중입니다' : '가까운 대여소가 없습니다\n폰에서 추가하세요', hint: ' ', hintBright: false }
  const { name } = stations[i]
  const place = stations.length > 1 ? `${i + 1}/${stations.length}` : '자전거 대여소'
  if (!board) return { status: place, body: `${oneLine(name)}\n${error || '받는 중입니다'}`, hint: error ? '누르면 다시 받기' : ' ', hintBright: false }
  const count = board.counts.get(stations[i].id)
  const dist = dists.get(stations[i].id)
  const old = now - board.at >= OLD_MS
  const hint = error ? `${clock(board.at)} 정보 · ${error}`
    : paused ? `멈춤 · ${clock(board.at)} 정보 · 누르면 새로`
      : old ? `${clock(board.at)}에 받은 오래된 정보`
        : ' '
  const status = `${place} · ${clock(board.at)} 기준`
  return {
    layout: sceneOf(stations, i, board.counts, dist, hint.trim() || status, old),
    status,
    body: `${oneLine(name)}\n${[bikesText(count), dist === undefined ? '' : `${dist}m`].filter(Boolean).join(' · ')}`,
    hint: oneLine(hint), hintBright: old, focus: 1,
  }
}

/** 밀면 다음 대여소. 끝에서는 처음으로 */
export function move(stations: Station[], id: string | null, by: 1 | -1): string | null {
  if (!stations.length) return id
  const i = stations.findIndex((s) => s.id === id)
  return stations[(Math.max(0, i) + by + stations.length) % stations.length].id
}
