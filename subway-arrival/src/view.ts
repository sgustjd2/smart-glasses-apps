// 안경에 띄울 글을 만든다. 한 장은 역 하나의 노선 하나다.
import { getTextWidth } from '@evenrealities/pretext'
import type { Box, Layout, Pic } from './scene.ts'
import type { Train } from './subway.ts'
import { oneLine } from './text.ts'

/** 받은 도착 정보. at은 지하철 정보 서버에서 받은 때 */
export type Board = { at: number; trains: Train[] }
/** hint가 있으면 제목 대신 띄운다. focus는 밝게 보일 줄(없으면 모두), paragraph는 여러 줄로 넘기는 글 */
export type GlassesView = { status: string; body: string; hint: string; hintBright: boolean; focus?: number; paragraph?: boolean; layout?: Layout }

/** 이보다 오래된 정보는 오래됐다고 밝게 알린다 */
export const OLD_MS = 90_000

export const clock = (at: number) => { const d = new Date(at); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }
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

/** 방향마다 먼저 오는 두 열차. sec는 지금 남은 초 */
export function directions(board: Board, line: string, now: number) {
  const passed = Math.max(0, (now - board.at) / 1000)
  // 지나갔을 열차는 뺀다.
  const trains = board.trains.filter((t) => t.line === line && (leftOf(t, passed) ?? 0) >= -60)
  return [...new Set(trains.map((t) => t.dir))].sort().slice(0, 2).map((dir) => {
    // 남은 역이 적은 것부터. 남은 시간을 모르는 열차가 뒤로 밀려 안 보이지 않게 한다.
    const same = trains.filter((t) => t.dir === dir).sort((a, b) => a.stops - b.stops || (a.sec ?? 0) - (b.sec ?? 0))
    const shown: Train[] = same.slice(0, 2).map((t) => ({ ...t, sec: leftOf(t, passed) }))
    // 갈라지는 역에서는 열차마다 방면이 다르므로 그때는 적지 않는다.
    const toward = shown.every((t) => t.toward === shown[0].toward) ? shown[0].toward : ''
    return { dir, toward, shown }
  })
}
type Direction = ReturnType<typeof directions>[number]

/** 방향마다 한 줄: 어느 쪽인지와 먼저 오는 두 열차. 폰과 그림이 안 될 때의 글이다 */
export const trainLines = (board: Board, line: string, now: number): string[] =>
  directions(board, line, now).map(({ dir, toward, shown }) => `${toward || dir} · ${shown.map((t) => timeText(t, 0)).join(', ')}`)

export const whenOf = (t: Train) => (t.sec === null ? t.note : t.sec < 60 ? '곧' : `${Math.floor(t.sec / 60)}분`)

export const destOf = (t: Train) => `${t.dest}행`.replace(/행행$/, '행')

/** 한 방향의 먼저 오는 열차: 왼쪽에 방면과 행선지, 오른쪽에 큰 남은 시간 */
function arrivalPic({ dir, toward, shown: [t] }: Direction, y: number): Pic {
  const badge = [t.express ? '급행' : '', t.last ? '막차' : ''].filter(Boolean).join(' ')
  const badgeWidth = badge.length > 2 ? 100 : 52
  const big: Pic['ops'][number] = t.sec === null ? ['text', t.note, 138, 66, 28, '#fff', 'left', 148]
    : t.sec < 60 ? ['run', 138, 74, [['곧 도착', 42]], 148]
      : ['run', 148, 88, [[`${Math.floor(t.sec / 60)}`, 92], ['분', 30]], 138]
  return {
    x: 168, y, w: 288, h: 104,
    ops: [
      ['text', toward || dir, 4, 28, 24, '#999', 'left', 128],
      ['text', destOf(t), 4, 66, 32, '#fff', 'left', 128],
      ...(badge ? ([['rect', 4, 76, badgeWidth, 26, '#fff', true], ['text', badge, badgeWidth / 2 + 4, 96, 19, '#000', 'center']] as Pic['ops']) : []),
      big,
    ],
  }
}

/** 상자 폭에 맞게 자른다 */
const fitIn = (text: string, width: number) => {
  if (getTextWidth(text) <= width) return text
  const chars = [...text]
  while (chars.length && getTextWidth(`${chars.join('')}…`) > width) chars.pop()
  return `${chars.join('')}…`
}

/** 왼쪽에 역 목록(역이 하나면 노선), 가운데에 방향별 큰 시간, 오른쪽에 그다음 열차 */
function sceneOf(stations: string[], i: number, lines: string[], line: string, dirs: Direction[], title: string, bright: boolean): Layout {
  const names = stations.length > 1 ? stations.map(titleOf) : lines
  const at = stations.length > 1 ? i : Math.max(0, lines.indexOf(line))
  const first = Math.max(0, Math.min(at - 1, names.length - 6))
  const list = names.slice(first, first + 6).map((name, n) => fitIn(`${first + n === at ? '> ' : '   '}${name}`, 132)).join('\n')
  const next = dirs.map(({ shown }, row): Box => ({ x: 460, y: 58 + row * 116, w: 116, h: 62, color: 2, text: shown[1] ? `다음 ${fitIn(whenOf(shown[1]), 56)}\n${fitIn(shown[1].dest, 104)}` : ' ' }))
  return {
    key: `${stations[i]}|${line}|${dirs.map((d) => d.dir)}`,
    boxes: [
      { x: 4, y: 4, w: 156, h: 280, text: list, border: 1 },
      { x: 168, y: 4, w: 404, h: 35, text: fitIn(title, 392), color: bright ? 4 : 2 },
      ...next,
    ],
    pics: dirs.map((d, row) => arrivalPic(d, 46 + row * 116)),
  }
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
  const dirs = directions(board, chosen, now)
  return {
    layout: dirs.length ? sceneOf(stations, i, lines, chosen, dirs, reason ? (getTextWidth(hint) <= 392 ? hint : `${clock(board.at)} · ${reason}`) : `${fitIn(titleOf(stations[i]), 392 - getTextWidth(` · ${chosen} · ${clock(board.at)} 기준`))} · ${chosen} · ${clock(board.at)} 기준`, old) : undefined,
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
