// 안경에 띄울 글을 만든다.
import type { Big } from './big.ts'
import type { Arrival, Bus } from './bus.ts'
import { getTextWidth } from '@evenrealities/pretext'
import { BIG_LINES, BODY_LINES, LINE_WIDTH } from './device.ts'
import type { Stop } from './stops.ts'
import { oneLine } from './text.ts'

/** 받은 도착 정보. at은 버스 서버가 알려 준 때 */
export type Board = { at: number; buses: Bus[]; next?: string[] }
/** 위에서부터 정류장과 받은 때, 버스. hint가 있으면 제목 대신 띄우고, hintBright면 밝게 한다. focus는 밝게 보일 줄.
 *  big은 먼저 오는 두 대를 크게 보여 줄 때의 글이고, 큰 글자를 못 쓰면 위의 글을 그대로 쓴다. of가 바뀌면 화면을 다시 만든다 */
export type GlassesView = { status: string; body: string; hint: string; hintBright: boolean; focus?: number; big?: { of: string; items: Big[]; body: string; hint?: string; focus?: number } }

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
const shortNotes = ({ first, second }: Bus, passed: number) => {
  const now = [first!.left && passed < 60 ? `${first!.left}정거장 전` : '', first!.last ? '막차' : first!.full ? '만차' : ''].filter(Boolean).join(' ')
  return [now, second && second.sec !== null ? `다음 ${timeText(second, passed)}` : ''].filter(Boolean)
}
/** 한 줄에는 이름과 시간만 두고, 다음 버스는 괄호에 넣는다 */
function busText(name: string, bus: Bus | undefined, passed: number): string {
  if (!bus?.first) return `${name} · 정보 없음`
  const { first, second } = bus
  const time = [timeText(first, passed), first.last ? '막차' : first.full ? '만차' : ''].filter(Boolean).join(' ')
  return `${name} · ${time}${second && second.sec !== null ? ` (다음 ${timeText(second, passed)})` : ''}`
}

/** 길면 이름만 줄인다. 앞의 순번과 뒤의 시각은 남긴다 */
function titled(head: string, name: string, tail: string): string {
  const fits = (x: string) => getTextWidth(oneLine(x)) <= LINE_WIDTH && !oneLine(x).endsWith('…')
  if (fits(head + name + tail)) return oneLine(head + name + tail)
  const chars = [...name]
  while (chars.length && !fits(`${head}${chars.join('')}...${tail}`)) chars.pop()
  return oneLine(`${head}${chars.join('').trimEnd()}...${tail}`)
}

/** 넘치면 마지막 줄에 몇 대가 더 있는지 적는다 */
const fitLines = (lines: string[], max: number) =>
  (lines.length <= max ? lines : [...lines.slice(0, max - 1), `그 밖에 ${lines.length - max + 1}대`]).map(oneLine).join('\n')

/** 먼저 오는 버스부터. 오지 않는 버스는 뒤에 둔다 */
export const busLines = (stop: Stop, board: Board, now: number): string[] => busRows(stop, board, now).map((x) => x.text)
function busRows(stop: Stop, board: Board, now: number) {
  const passed = Math.max(0, (now - board.at) / 1000)
  const routes = stop.routes.length ? stop.routes : board.buses
  return routes
    .map((r) => { const bus = board.buses.find((b) => b.id === r.id); 
      const sec = leftSec(bus?.first ?? null, passed)
      // 이미 지나갔을 수 있는 버스는 크게 보여 주지 않는다.
      const big: Big | null = sec !== null && sec >= -60 ? { title: r.name, value: timeText(bus!.first!, passed), notes: shortNotes(bus!, passed) } : null
      return { sec: sec ?? Infinity, text: busText(r.name, bus, passed), big }
    })
    .sort((a, b) => (a.sec === b.sec ? 0 : a.sec - b.sec))
}

/** error 마지막으로 받지 못한 까닭, paused 저절로 새로 고치기를 멈췄는지 */
export function glassesView(stops: Stop[], shown: number | null, board: Board | null, now: number, error: string, paused: boolean, locating = false): GlassesView {
  const i = stops.findIndex((x) => x.id === shown)
  if (i < 0 && locating) return { status: '버스 도착', body: '가까운 정류장을\n찾는 중입니다', hint: ' ', hintBright: false }
  if (i < 0) return { status: '버스 도착', body: '폰에서 정류장을\n추가하세요', hint: ' ', hintBright: false }
  // 길 양쪽의 이름이 같으므로, 저장하지 않은 정류장은 방향을 함께 보여 준다.
  const toward = !stops[i].routes.length && board?.next?.[0] ? ` (다음 ${board.next[0]})` : ''
  const pos = stops.length > 1 ? `${i + 1}/${stops.length} · ` : ''
  const name = stops[i].name + toward
  if (!board) return { status: titled(pos, name, ''), body: error ? `${oneLine(error)}\n누르면 다시 받기` : '받는 중입니다', hint: ' ', hintBright: false, focus: 0 }
  const rows = busRows(stops[i], board, now)
  const body = fitLines(rows.map((x) => x.text), BODY_LINES) || '도착 정보가 없습니다'
  const old = now - board.at >= OLD_MS
  const at = clock(board.at)
  // 제목 대신 띄우는 글에도 받은 시각을 넣는다. 길면 뒤가 잘리므로 오류는 시각을 앞에 둔다.
  const hint = error ? oneLine(`${pos}${at} 정보 · ${error}`)
    : paused ? titled(pos, name, ` · ${at} 멈춤 · 누르면 새로`)
      : old ? titled(pos, name, ` · ${at} 오래된 정보`)
        : ' '
  // 오래된 숫자는 크게 보여 주지 않는다.
  function bigOf() {
    const large = rows.slice(0, 2).filter((x) => x.big)
    const items = large.map((x) => x.big!)
    if (!items.length) return null
    const rest = rows.filter((x) => !large.includes(x)).map((x) => x.text)
    return { big: { of: stops[i].ars, items, body: fitLines(rest, BIG_LINES) || ' ' } }
  }
  return { status: titled(pos, name, ` · ${at} 기준`), body, hint, hintBright: old, focus: 0, ...(old ? null : bigOf()) }
}
