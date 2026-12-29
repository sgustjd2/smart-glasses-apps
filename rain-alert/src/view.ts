// 안경에 띄울 글을 만든다. 첫 장은 요약, 그 뒤는 시간별이다.
import { advice, dustLine, worstOf } from './air.ts'
import type { Forecast, Hour } from './forecast.ts'
import type { Layout, Pic } from './scene.ts'
import { oneLine } from './text.ts'

export type Board = { at: number; forecast: Forecast }
/** hint가 있으면 제목 대신 띄운다. focus는 밝게 보일 줄(없으면 모두), paragraph는 여러 줄로 넘기는 글 */
export type GlassesView = { status: string; body: string; hint: string; hintBright: boolean; focus?: number; paragraph?: boolean; layout?: Layout }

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
  [`${hourOf(h.end - HOUR, now)}`, `${Math.round(h.temp)}도`, h.chance === null ? '' : `${h.chance}%`, h.mm >= WET_MM ? `${h.snow ? '눈' : '비'} ${h.mm.toFixed(1)}mm` : '', h.air ? `먼지 ${worstOf(h.air)}` : ''].filter(Boolean).join(' · ')

type Sky = 'rain' | 'snow' | 'cloud' | 'sun'
/** 왼쪽에 아이콘, 오른쪽에 언제부터인지 크게 */
function skyPic(sky: Sky, label: string, big: string, below: string): Pic {
  const cloud: Pic['ops'] = [['circle', 30, 46, 18], ['circle', 52, 36, 24], ['circle', 72, 50, 15], ['rect', 14, 46, 72, 20, '#fff', true, 10]]
  const icon: Pic['ops'] = sky === 'sun'
    ? [['circle', 48, 56, 22], ...Array.from({ length: 8 }, (_, i): Pic['ops'][number] => {
        const [x, y] = [Math.cos((i * Math.PI) / 4), Math.sin((i * Math.PI) / 4)]
        return ['line', 48 + x * 30, 56 + y * 30, 48 + x * 42, 56 + y * 42, 4]
      })]
    : [...cloud, ...(sky === 'rain' ? [28, 50, 72].map((x): Pic['ops'][number] => ['line', x, 76, x - 7, 96, 4]) : []),
      ...(sky === 'snow' ? [26, 50, 74].map((x, i): Pic['ops'][number] => ['circle', x, i === 1 ? 92 : 80, 4]) : [])]
  return {
    x: 8, y: 42, w: 288, h: 116,
    ops: [...icon,
      ['text', label, 108, 26, 24, '#999', 'left', 180],
      ['text', big, 106, 78, big.length > 4 ? 40 : 56, '#fff', 'left', 182],
      ['text', below, 108, 110, 26, '#fff', 'left', 180]],
  }
}

/** 시간별 막대. 비 소식이 있으면 강수량, 없으면 확률. 값이 없으면 그리지 않는다 */
function graphPic(hours: Hour[]): Pic | null {
  const wet = hours.some((h) => h.mm >= WET_MM)
  const values = hours.map((h) => (wet ? h.mm : h.chance))
  if (values.every((v) => v === null)) return null
  const top = wet ? Math.max(2, ...values.map((v) => v ?? 0)) : 100
  const ops: Pic['ops'] = [['text', wet ? `시간별 강수량 · 최대 ${Math.max(...hours.map((h) => h.mm)).toFixed(1)}mm` : '시간별 강수 확률', 0, 20, 20, '#999'], ['line', 0, 92, 288, 92, 2, '#666']]
  values.forEach((v, i) => {
    const x = i * 24 + 3
    if (v === null) ops.push(['text', '?', x + 9, 86, 18, '#666', 'center'])
    else if (v > 0) { const h = Math.max(3, Math.round((v / top) * 62)); ops.push(['rect', x, 90 - h, 18, h, '#fff', true, 2]) }
    if (i % 3 === 0) ops.push(['text', `${new Date(hours[i].end - HOUR).getHours()}시`, x, 114, 18, '#999'])
  })
  return { x: 144, y: 164, w: 288, h: 120, ops }
}

/** 첫 장: 아이콘과 큰 시작 시각, 옆에 기온·확률·우산, 아래에 시간별 막대 */
function sceneOf(f: Forecast, now: number, title: string, bright: boolean): Layout {
  const hours = ahead(f, now)
  const s = summary(f, now)
  const first = hours.find((h) => h.mm >= WET_MM)
  let pic: Pic
  let note = ''
  if (f.wet) {
    pic = skyPic(f.snow ? 'snow' : 'rain', '지금', f.snow ? '눈' : '비', '오는 중')
    note = s.head.split('\n')[1]
  } else if (first) {
    const kind = first.snow ? '눈' : '비'
    const from = first.end - HOUR
    pic = from <= now ? skyPic(first.snow ? 'snow' : 'rain', '1시간 안에', '곧', kind)
      : skyPic(first.snow ? 'snow' : 'rain', new Date(from).getDate() === new Date(now).getDate() ? '오늘' : '내일', `${new Date(from).getHours()}시`, `쯤부터 ${kind}`)
  } else if (s.umbrella) pic = skyPic('cloud', '비 소식은 없지만', '올 수도', '있습니다')
  else {
    pic = skyPic('sun', `${hours.length}시간 동안`, '비 없음', '')
    // 그림에 이미 적혀 있어, 먼지 줄이 있으면 뺀다.
    note = f.air ? '' : '비 소식 없음'
  }
  const sky = [`지금 ${Math.round(f.temp)}도`, s.chance === null ? '' : `확률 최대 ${s.chance}%`].filter(Boolean)
  // 상자는 네 줄까지라, 먼지 줄이 있으면 기온과 확률을 한 줄에 둔다.
  const detail = [note, ...(f.air ? [sky.join(' · '), dustLine(f.air)] : sky), advice(s.umbrella, f.air)].filter(Boolean)
  const graph = graphPic(hours)
  return {
    key: 'rain|0',
    boxes: [
      { x: 8, y: 4, w: 560, h: 35, text: oneLine(title), color: bright ? 4 : 2 },
      { x: 308, y: 42, w: 264, h: 116, text: detail.join('\n') },
    ],
    pics: graph ? [pic, graph] : [pic],
  }
}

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
    const air = board.forecast.air
    body = [s.head, detail, air ? dustLine(air) : '', advice(s.umbrella, air)].filter(Boolean).join('\n').split('\n').slice(0, air ? 5 : 3).map(oneLine).join('\n')
  }
  const status = `${page ? `시간별 ${page}/${PAGES - 1}` : '비 알림'} · ${clock(board.at)} 기준`
  const layout = page ? undefined : sceneOf(board.forecast, now, hint.trim() || status, old)
  return { layout, status, body: body || ' ', hint: oneLine(hint) || ' ', hintBright: old, focus: page ? undefined : 0 }
}

export const move = (page: number, by: 1 | -1) => (page + by + PAGES) % PAGES
