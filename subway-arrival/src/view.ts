// 안경에 띄울 글을 만든다. 한 장은 역 하나의 노선 하나다.
import type { Train } from './subway.ts'
import { oneLine } from './text.ts'

/** 받은 도착 정보. at은 지하철 정보 서버에서 받은 때 */
export type Board = { at: number; trains: Train[] }
/** hint가 있으면 제목 대신 띄운다. focus는 밝게 보일 줄(없으면 모두), paragraph는 여러 줄로 넘기는 글 */
export type GlassesView = { status: string; body: string; hint: string; hintBright: boolean; focus?: number; paragraph?: boolean }

/** 이보다 오래된 정보는 오래됐다고 밝게 알린다 */
export const OLD_MS = 90_000

const clock = (at: number) => { const d = new Date(at); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }
/** 좌표표에는 '서울역'처럼 이미 역이 붙은 이름이 있다 */
export const titleOf = (station: string) => {
  // 괄호 속 부제는 좁은 화면에서 뺀다.
  const name = station.replace(/\(.*\)$/, '')
  return name.endsWith('역') ? name : `${name}역`
}

export const linesOf = (board: Board | null): string[] => [...new Set(board?.trains.map((t) => t.line) ?? [])].sort((a, b) => a.localeCompare(b, 'ko', { numeric: true }))

const leftOf = (t: Train, passed: number) => (t.sec === null ? null : t.sec - passed)

function timeText(t: Train, passed: number): string {
  const sec = leftOf(t, passed)
  const when = sec === null ? t.note : sec < 60 ? '곧 도착' : `${Math.floor(sec / 60)}분`
  return [when, t.dest, t.express ? '급행' : '', t.last ? '막차' : ''].filter(Boolean).join(' ')
}

/** 방향마다 한 줄: 어느 쪽인지와 먼저 오는 두 열차 */
export function trainLines(board: Board, line: string, now: number): string[] {
  const passed = Math.max(0, (now - board.at) / 1000)
  // 지나갔을 열차는 뺀다.
  const trains = board.trains.filter((t) => t.line === line && (leftOf(t, passed) ?? 0) >= -60)
  return [...new Set(trains.map((t) => t.dir))].sort().slice(0, 2).flatMap((dir) => {
    // 남은 역이 적은 것부터. 남은 시간을 모르는 열차가 뒤로 밀려 안 보이지 않게 한다.
    const same = trains.filter((t) => t.dir === dir).sort((a, b) => a.stops - b.stops || (a.sec ?? 0) - (b.sec ?? 0))
    const shown = same.slice(0, 2)
    // 갈라지는 역에서는 열차마다 방면이 다르므로 그때는 적지 않는다.
    const toward = shown.every((t) => t.toward === shown[0].toward) ? shown[0].toward : ''
    return [`${toward || dir} · ${shown.map((t) => timeText(t, passed)).join(', ')}`]
  })
}

type Input = { stations: string[]; station: string | null; line: string; board: Board | null; now: number; error: string; paused: boolean; locating: boolean }

export function glassesView({ stations, station, line, board, now, error, paused, locating }: Input): GlassesView {
  const i = station === null ? -1 : stations.indexOf(station)
  if (i < 0) return { status: '지하철 도착', body: locating ? '가까운 역을\n찾는 중입니다' : '가까운 역이 없습니다\n폰에서 역을 추가하세요', hint: ' ', hintBright: false }
  const lines = linesOf(board)
  // 고른 노선에 지금 열차가 없어도 다른 노선으로 말없이 바꾸지 않는다.
  const chosen = line || lines[0] || ''
  const place = [stations.length > 1 ? `${i + 1}/${stations.length}` : '', titleOf(stations[i]), chosen]
  if (!board) return { status: oneLine(place.filter(Boolean).join(' · ')), body: error || '받는 중입니다', hint: error ? '누르면 다시 받기' : ' ', hintBright: false }
  const rows = trainLines(board, chosen, now)
  const old = now - board.at >= OLD_MS
  const reason = error || (paused ? '멈춤 · 누르면 새로' : old ? '오래된 정보' : '')
  // 알림이 길면 역 이름을 줄인다. 노선, 시각, 알림은 남긴다.
  const tail = [chosen, clock(board.at), reason].filter(Boolean).join(' · ')
  let name = titleOf(stations[i])
  while (name.length > 2 && oneLine(`${name} · ${tail}`) !== `${name} · ${tail}`) name = `${name.replace(/…$/, '').slice(0, -1)}…`
  const hint = reason ? `${name} · ${tail}` : ' '
  return {
    status: oneLine(`${place.filter(Boolean).join(' · ')} · ${clock(board.at)} 기준`),
    // 서울 밖 일부 구간은 정보를 주지 않아, 열차가 없는 것과 구별할 수 없다.
    body: rows.map(oneLine).join('\n') || '받은 열차 정보가 없습니다\n운행이 끝났거나 정보가 없는 역입니다',
    hint: oneLine(hint), hintBright: old,
  }
}

/** 밀면 노선을 넘기고, 끝에서는 다음 역의 처음(또는 끝) 노선으로 간다. line이 ''이면 처음, null이면 끝 */
export function move(stations: string[], station: string | null, line: string, lines: string[], by: 1 | -1): { station: string | null; line: string | null } {
  const at = Math.max(0, lines.indexOf(line))
  if (lines[at + by] !== undefined) return { station, line: lines[at + by] }
  if (!stations.length) return { station, line }
  const i = stations.indexOf(station ?? '')
  const next = stations[(i + by + stations.length) % stations.length]
  // 역이 하나면 노선만 돈다.
  return { station: next, line: by === 1 ? '' : null }
}
