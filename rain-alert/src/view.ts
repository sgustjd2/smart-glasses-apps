// 안경에 띄울 글을 만든다. 첫 장은 요약, 그 뒤는 시간별이다.
import type { Forecast, Hour } from './forecast.ts'
import { oneLine } from './text.ts'

export type Board = { at: number; forecast: Forecast }
/** hint가 있으면 제목 대신 띄운다. focus는 밝게 보일 줄(없으면 모두), paragraph는 여러 줄로 넘기는 글 */
export type GlassesView = { status: string; body: string; hint: string; hintBright: boolean; focus?: number; paragraph?: boolean }

const HOUR = 3_600_000
/** 이보다 오래된 예보는 오래됐다고 밝게 알린다 */
export const OLD_MS = 45 * 60_000
/** 한 시간에 이만큼은 와야 온다고 본다 */
export const WET_MM = 0.1
/** 비 소식은 없어도 확률이 이만큼이면 알린다 */
const MAYBE = 50
const AHEAD = 12
const PER_PAGE = 3
export const PAGES = 3

const clock = (at: number) => { const d = new Date(at); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }
const hourOf = (at: number, now: number) => `${new Date(at).getDate() === new Date(now).getDate() ? '' : '내일 '}${new Date(at).getHours()}시`

/** 아직 지나지 않은 시간들. 예보의 값은 end까지 한 시간의 것이다 */
export const ahead = (f: Forecast, now: number): Hour[] => f.hours.filter((h) => h.end > now).slice(0, AHEAD)

export function summary(f: Forecast, now: number): { head: string; chance: number | null; umbrella: boolean } {
  const hours = ahead(f, now)
  const chances = hours.flatMap((h) => (h.chance === null ? [] : [h.chance]))
  const chance = chances.length ? Math.max(...chances) : null
  const first = hours.find((h) => h.mm >= WET_MM)
  if (f.wet) {
    const kind = f.snow ? '눈이' : '비가'
    const dry = hours.find((h) => h.mm < WET_MM)
    const stop = !dry ? '한동안 계속됩니다' : dry.end - HOUR <= now ? '곧 그칠 듯합니다' : `${hourOf(dry.end - HOUR, now)}쯤 그칠 듯`
    return { head: `지금 ${kind} 옵니다\n${stop}`, chance, umbrella: true }
  }
  if (first) {
    const kind = first.snow ? '눈' : '비'
    const from = first.end - HOUR
    return { head: from <= now ? `1시간 안에 ${kind}` : `${hourOf(from, now)}쯤부터 ${kind}`, chance, umbrella: true }
  }
  if (chance !== null && chance >= MAYBE) return { head: '비가 올 수도 있습니다', chance, umbrella: true }
  return { head: `${hours.length}시간 동안 비 소식 없음`, chance, umbrella: false }
}

const hourLine = (h: Hour, now: number) =>
  [`${hourOf(h.end - HOUR, now)}`, `${Math.round(h.temp)}도`, h.chance === null ? '' : `${h.chance}%`, h.mm >= WET_MM ? `${h.snow ? '눈' : '비'} ${h.mm.toFixed(1)}mm` : ''].filter(Boolean).join(' · ')

type Input = { board: Board | null; page: number; now: number; error: string; paused: boolean; locating: boolean }

export function glassesView({ board, page, now, error, paused, locating }: Input): GlassesView {
  const hours = board ? ahead(board.forecast, now) : []
  if (!board || !hours.length) {
    const body = error || (board ? '지난 예보입니다' : locating ? '위치를 확인하고\n예보를 받는 중입니다' : '위치를 받지 못했습니다')
    return { status: '비 알림', body, hint: locating ? ' ' : '누르면 다시 받기', hintBright: false }
  }
  const old = now - board.at >= OLD_MS
  const hint = error ? `${clock(board.at)} 예보 · ${error}`
    : paused ? `멈춤 · ${clock(board.at)} 예보 · 누르면 새로`
      : old ? `${clock(board.at)}에 받은 오래된 예보`
        : ' '
  let body: string
  if (page) body = hours.slice((page - 1) * PER_PAGE, page * PER_PAGE).map((h) => hourLine(h, now)).join('\n')
  else {
    const s = summary(board.forecast, now)
    const detail = [`지금 ${Math.round(board.forecast.temp)}도`, s.chance === null ? '' : `강수 확률 최대 ${s.chance}%`].filter(Boolean).join(' · ')
    // 지금 올 때는 요약이 두 줄이라 우산 안내가 빠진다.
    body = [s.head, detail, s.umbrella ? '우산 챙기세요' : ''].filter(Boolean).join('\n').split('\n').slice(0, 3).map(oneLine).join('\n')
  }
  return { status: `${page ? `시간별 ${page}/${PAGES - 1}` : '비 알림'} · ${clock(board.at)} 기준`, body: body || ' ', hint: oneLine(hint) || ' ', hintBright: old, focus: page ? undefined : 0 }
}

export const move = (page: number, by: 1 | -1) => (page + by + PAGES) % PAGES
