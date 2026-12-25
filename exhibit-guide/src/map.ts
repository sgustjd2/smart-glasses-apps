// 안경에 보낼 약도를 그린다. 지금 전시는 채운 동그라미, 다음 전시는 테두리 동그라미로 구분한다.
import { MAP_HEIGHT, MAP_WIDTH } from './device.ts'
import { unpack } from './plan.ts'
import type { Plan, Point } from './tour.ts'

type Spot = Point & { no: string }
export type MapView = { area: string; plan: Plan; now: Spot; next: Spot | null; others: Point[] }

const R = 13

export function drawMap(g: CanvasRenderingContext2D, { plan, now, next, others }: MapView) {
  g.fillStyle = '#000'
  g.fillRect(0, 0, MAP_WIDTH, MAP_HEIGHT)
  // 세로로 긴 평면도는 가운데에 둔다.
  const ox = Math.floor((MAP_WIDTH - plan.w) / 2)
  const oy = Math.floor((MAP_HEIGHT - plan.h) / 2)
  g.fillStyle = '#555'
  if (plan.lines) unpack(plan.lines, plan.w * plan.h).forEach((on, i) => { if (on) g.fillRect(ox + (i % plan.w), oy + Math.floor(i / plan.w), 1, 1) })
  g.strokeStyle = '#555'
  g.lineWidth = 2
  g.strokeRect(ox + 1, oy + 1, plan.w - 2, plan.h - 2)

  // 가장자리에 찍어도 동그라미가 잘리지 않게 한다.
  const put = ({ x, y }: Point) => ({ x: Math.min(Math.max(ox + x * plan.w, R + 1), MAP_WIDTH - R - 1), y: Math.min(Math.max(oy + y * plan.h, R + 1), MAP_HEIGHT - R - 1) })
  const circle = (p: Point, r: number) => { g.beginPath(); g.arc(p.x, p.y, r, 0, Math.PI * 2) }
  g.fillStyle = '#999'
  for (const o of others) { circle(put(o), 4); g.fill() }

  const a = put(now)
  const label = (p: Point, no: string, color: string) => {
    g.font = `700 ${no.length > 2 ? 13 : 17}px sans-serif`
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillStyle = color
    g.fillText(no, p.x, p.y + 1)
  }
  if (next) {
    const b = put(next)
    g.strokeStyle = '#aaa'
    g.lineWidth = 3
    g.setLineDash([6, 5])
    g.beginPath()
    g.moveTo(a.x, a.y)
    g.lineTo(b.x, b.y)
    g.stroke()
    g.setLineDash([])
    circle(b, R)
    g.fillStyle = '#000'
    g.fill()
    g.stroke()
    label(b, next.no, '#ccc')
  }
  circle(a, R)
  g.fillStyle = '#fff'
  g.fill()
  label(a, now.no, '#000')
}

export async function mapPng(view: MapView): Promise<Uint8Array> {
  const canvas = document.createElement('canvas')
  canvas.width = MAP_WIDTH
  canvas.height = MAP_HEIGHT
  drawMap(canvas.getContext('2d')!, view)
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'))
  if (!blob) throw new Error('약도를 그리지 못함')
  return new Uint8Array(await blob.arrayBuffer())
}
