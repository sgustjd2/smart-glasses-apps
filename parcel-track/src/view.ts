// 안경에 띄울 글을 만든다.
import { CARRIERS, type Parcel } from './parcels.ts'
import { oneLine } from './text.ts'

/** hint가 있으면 제목 대신 띄운다. focus는 밝게 보일 줄(없으면 모두), paragraph는 여러 줄로 넘기는 글 */
export type GlassesView = { status: string; body: string; hint: string; hintBright: boolean; focus?: number; paragraph?: boolean }
/** at 서버에서 목록을 받은 때 */
export type Board = { at: number; parcels: Parcel[] }

const NAMES: Record<string, string> = {
  INFORMATION_RECEIVED: '보낼 준비 중', AT_PICKUP: '택배사가 가져감', IN_TRANSIT: '이동 중', ATTEMPT_FAIL: '받지 못해 다시 배달 예정',
  DELIVERED: '배달 완료', AVAILABLE_FOR_PICKUP: '찾아갈 수 있음', EXCEPTION: '문제가 생김',
}
const two = (n: number) => String(n).padStart(2, '0')
const sameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString()
/** 오늘이면 시각만, 아니면 날짜도 */
export function when(ms: number, now: number): string {
  const d = new Date(ms)
  const clock = `${two(d.getHours())}:${two(d.getMinutes())}`
  return sameDay(ms, now) ? clock : `${d.getMonth() + 1}/${d.getDate()} ${clock}`
}
export function stateText({ status: s }: Parcel, now: number): string {
  // 어제 온 소식이면 '오늘'이 아니다.
  if (s.code === 'OUT_FOR_DELIVERY') return s.time !== null && sameDay(s.time, now) ? '오늘 배달 중' : '배달 중'
  return NAMES[s.code] ?? '상태를 알 수 없음'
}

const OLD_MS = 5 * 60_000

/** parcels 보여 줄 차례대로 놓은 목록. error 서버에서 받지 못한 까닭 */
export function glassesView(board: Board | null, parcels: Parcel[], shown: string | null, error: string, now: number): GlassesView {
  const old = !!board && now - board.at >= OLD_MS
  const warn = error ? { hint: error, hintBright: true } : null
  if (!parcels.length) return { status: '택배 위치', body: board ? '오는 택배가 없습니다' : error || '받는 중입니다', hint: ' ', hintBright: false, focus: 0, ...(board ? warn : null) }
  const i = Math.max(0, parcels.findIndex((p) => p.id === shown))
  const p = parcels[i]
  const s = p.status
  const body = [[...new Set([p.name, CARRIERS[p.carrier]])].join(' · '), [stateText(p, now), s.place].filter(Boolean).join(' · '), s.text.replace(/\s+/g, ' ')]
  const position = `${i + 1}/${parcels.length}`
  const time = when(s.time ?? s.at, now)
  const note = error || (old ? '오래됨, 누르면 새로 고침' : p.error)
  return {
    status: oneLine(`${position} · ${time} 소식`),
    body: body.filter(Boolean).map(oneLine).join('\n'),
    // 알림이 제목을 대신하므로 몇 번째인지와 소식이 온 때를 앞에 남긴다.
    hint: note ? oneLine(`${position} · ${time} · ${note}`) : ' ',
    hintBright: !!note,
    focus: 1,
  }
}
