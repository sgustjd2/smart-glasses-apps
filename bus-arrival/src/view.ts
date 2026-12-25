// 안경에 띄울 글을 만든다.
import type { Arrival, Bus } from './bus.ts'
import { BODY_LINES } from './device.ts'
import type { Stop } from './stops.ts'
import { oneLine } from './text.ts'

/** 받은 도착 정보. at은 버스 서버가 알려 준 때 */
export type Board = { at: number; buses: Bus[] }
/** 위에서부터 정류장과 받은 때, 버스, 안내. hintBright면 안내도 밝게 한다 */
export type GlassesView = { status: string; body: string; hint: string; hintBright: boolean }

/** 이보다 오래된 정보는 오래됐다고 밝게 알린다 */
export const OLD_MS = 90_000

const clock = (at: number) => { const d = new Date(at); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }

/** 받은 뒤로 지난 시간을 뺀 남은 초 */
const leftSec = (a: Arrival | null, passed: number) => (a?.sec === null || a?.sec === undefined ? null : a.sec - passed)

function timeText(a: Arrival, passed: number): string {
  const sec = leftSec(a, passed)
  if (sec === null) return a.note
  // 오래전에 받은 정보라면 이미 지나갔을 수 있다.
  if (sec < -60) return '지나갔을 수 있음'
  return sec < 60 ? '곧 도착' : `${Math.floor(sec / 60)}분`
}
function busText(name: string, bus: Bus | undefined, passed: number): string {
  if (!bus?.first) return `${name} · 정보 없음`
  const { first, second } = bus
  const parts = [timeText(first, passed)]
  if (first.left && passed < 60) parts.push(`${first.left}정거장 전`)
  if (first.last) parts.push('막차')
  if (first.full) parts.push('만차')
  if (second && second.sec !== null) parts.push(`다음 ${timeText(second, passed)}`)
  return `${name} · ${parts.join(' · ')}`
}

/** 먼저 오는 버스부터. 오지 않는 버스는 뒤에 둔다 */
export function busLines(stop: Stop, board: Board, now: number): string[] {
  const passed = Math.max(0, (now - board.at) / 1000)
  return stop.routes
    .map((r) => { const bus = board.buses.find((b) => b.id === r.id); return { sec: leftSec(bus?.first ?? null, passed) ?? Infinity, text: busText(r.name, bus, passed) } })
    .sort((a, b) => (a.sec === b.sec ? 0 : a.sec - b.sec))
    .map((x) => x.text)
}

/** error 마지막으로 받지 못한 까닭, paused 저절로 새로 고치기를 멈췄는지 */
export function glassesView(stops: Stop[], shown: number | null, board: Board | null, now: number, error: string, paused: boolean): GlassesView {
  const i = stops.findIndex((x) => x.id === shown)
  if (i < 0) return { status: '버스 도착', body: '폰에서 정류장을\n추가하세요', hint: ' ', hintBright: false }
  const place = [stops.length > 1 ? `${i + 1}/${stops.length}` : '', stops[i].name].filter(Boolean).join(' · ')
  if (!board) return { status: oneLine(place), body: error || '받는 중입니다', hint: error ? '누르면 다시 받기' : ' ', hintBright: false }
  const lines = busLines(stops[i], board, now)
  const body = lines.slice(0, BODY_LINES).map(oneLine).join('\n')
  const old = now - board.at >= OLD_MS
  const hint = error ? `${error}${old ? ` · ${clock(board.at)} 정보` : ''}`
    : paused ? '멈춤 · 누르면 새로 고침'
      : old ? `${clock(board.at)}에 받은 오래된 정보`
        : lines.length > BODY_LINES ? `그 밖에 ${lines.length - BODY_LINES}대` : stops.length > 1 ? '밀면 다른 정류장' : ' '
  return { status: oneLine(`${place} · ${clock(board.at)} 기준`), body, hint: oneLine(hint), hintBright: old }
}
