// 안경에 띄울 글과 배치를 만든다.
import { averagePace, currentPace, elapsed, type State } from './run.ts'
import type { Box, Layout } from './scene.ts'
import { oneLine } from './text.ts'

/** hint가 있으면 제목 대신 띄운다 */
export type GlassesView = { status: string; body: string; hint: string; hintBright: boolean; focus?: number; paragraph?: boolean; layout?: Layout }
/** wait는 첫 위치를 기다림, lost는 끊김, fail은 위치를 받을 수 없음 */
export type Gps = 'ok' | 'wait' | 'lost' | 'fail'

export function clock(ms: number): string {
  const s = Math.floor(ms / 1000)
  const two = (n: number) => String(n).padStart(2, '0')
  return s < 3600 ? `${Math.floor(s / 60)}:${two(s % 60)}` : `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`
}
/** 1km에 걸리는 시간 */
export function paceText(ms: number | null): string {
  if (ms === null || ms >= 3_600_000) return `--'--"`
  const s = Math.round(ms / 1000)
  return `${Math.floor(s / 60)}'${String(s % 60).padStart(2, '0')}"`
}
/** 덜 온 거리를 올려 적지 않도록 버린다 */
export const km = (meters: number) => (Math.floor(meters / 10) / 100).toFixed(2)
/** 1km마다 걸린 시간 */
export const laps = (splits: number[]) => splits.map((t, i) => t - (splits[i - 1] ?? 0))

const GPS_TEXT = { wait: '위치 찾는 중', lost: '위치가 끊겨 거리가 멈췄습니다', fail: '위치를 받지 못합니다. 위치 권한을 확인하세요' }

export function glassesView(s: State, now: number, page: number, gps: Gps): GlassesView {
  const view = (status: string, body: string[], bright = false): GlassesView =>
    ({ status, body: body.map(oneLine).join('\n'), hint: ' ', hintBright: bright, focus: 0 })
  if (s.phase === 'idle') return view('걷기·달리기', ['누르면 시작', '거리와 시간, 속도를 잽니다'])

  const finished = s.phase === 'finished'
  const trouble = s.phase === 'running' && gps !== 'ok'
  const title = s.phase === 'paused' ? '일시정지 · 누르면 계속, 밀면 끝' : finished ? '끝 · 누르면 처음으로' : trouble ? GPS_TEXT[gps as keyof typeof GPS_TEXT] : ' '
  const average = `평균 ${paceText(averagePace(s, now))}/km`
  if (page === 1) {
    const rows = laps(s.splits).map((t, i) => `${i + 1}km   ${clock(t)}`).slice(-2)
    return { ...view(title.trim() || '구간 기록', [average, ...(rows.length ? rows : ['1km를 가면 구간이 생깁니다'])]), hintBright: false }
  }
  const time = clock(elapsed(s, now))
  const pace = finished ? average : `${paceText(currentPace(s, now))}/km`
  const bright = trouble || s.phase !== 'running'
  const box = (x: number, y: number, w: number, text: string, color: number): Box => ({ x, y, w, h: 35, text, color })
  return {
    ...view(title, [`${km(s.dist)} km`, time, pace], bright),
    // 걸으며 보므로 가운데를 비우고 아래에 둔다.
    layout: {
      key: 'run',
      boxes: [box(8, 6, 560, oneLine(title) || ' ', bright ? 4 : 2), box(8, 240, 180, time, 4), box(204, 240, 364, pace, 4)],
      pics: [{ x: 8, y: 136, w: 288, h: 96, ops: [['run', 4, 80, [[km(s.dist), 80], [' km', 32]]]] }],
    },
  }
}
