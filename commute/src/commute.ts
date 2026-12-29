// 어느 역과 정류장을 보여 줄지 정하고, 둘을 한 화면에 담는다. 한쪽만 크게 볼 때는 원래 앱의 화면을 그대로 쓴다.
import { getTextWidth } from '@evenrealities/pretext'
import type { NearStation } from '../../bus-arrival/src/bus.ts'
import { nearStop, type Stop } from '../../bus-arrival/src/stops.ts'
import { type Board as BusBoard, busLines, glassesView as busView } from '../../bus-arrival/src/view.ts'
import type { Near } from '../../subway-arrival/src/subway.ts'
import { oneLine } from '../../subway-arrival/src/text.ts'
import { type Board as TrainBoard, clock, type GlassesView, glassesView as subwayView, linesOf, OLD_MS, titleOf, trainLines } from '../../subway-arrival/src/view.ts'

/** 폰에서 고른 곳. stations는 역마다 고른 노선, stops는 정류장 번호. 가까이 있을 때 먼저 보여 준다 */
export type Pins = { stations: Record<string, string>; stops: string[] }
export const NO_PINS: Pins = { stations: {}, stops: [] }
export function parsePins(raw: string): Pins {
  try {
    const v = JSON.parse(raw) as Pins
    return Array.isArray(v?.stops) && typeof v.stations === 'object' && v.stations ? v : NO_PINS
  } catch { return NO_PINS }
}
/** 마지막에 고른 것이 앞에 온다 */
export const pinStation = (p: Pins, name: string, line: string): Pins => ({ ...p, stations: Object.fromEntries([[name, line], ...Object.entries(p.stations).filter(([n]) => n !== name)]) })
export const pinStop = (p: Pins, ars: string): Pins => ({ ...p, stops: [ars, ...p.stops.filter((x) => x !== ars)] })

export type World = {
  /** 가까운 순서 */
  stations: Near[]
  stops: NearStation[]
  trains: Map<string, TrainBoard>
  buses: Map<string, BusBoard>
  /** 'subway|역' 또는 'bus|번호'마다 받지 못한 까닭 */
  errors: Map<string, string>
}

/** 고른 곳이 가까이 있으면 그것, 아니면 가장 가까운 곳 */
export function pickStation(w: World, pins: Pins): { name: string; line: string } | null {
  const name = Object.keys(pins.stations).find((n) => w.stations.some((s) => s.name === n)) ?? w.stations[0]?.name
  if (!name) return null
  return { name, line: pins.stations[name] || linesOf(w.trains.get(name) ?? null)[0] || '' }
}
export function pickStop(w: World, pins: Pins): Stop | null {
  const found = pins.stops.map((ars) => w.stops.find((s) => s.ars === ars)).find(Boolean) ?? w.stops[0]
  return found ? nearStop(found) : null
}

export type Page = { key: string } & ({ kind: 'both' } | { kind: 'subway'; station: string; line: string } | { kind: 'bus'; stop: Stop })
const subwayPage = (station: string, line: string): Page => ({ key: `subway|${station}|${line}`, kind: 'subway', station, line })
const busPage = (stop: Stop): Page => ({ key: `bus|${stop.ars}`, kind: 'bus', stop })

/** 반지로 넘기는 차례: 둘 다 있으면 함께 보기, 지하철 노선과 역, 버스 정류장. 고른 곳이 앞에 온다 */
export function pagesOf(w: World, pins: Pins): Page[] {
  const station = pickStation(w, pins)
  const stop = pickStop(w, pins)
  const names = station ? [station.name, ...w.stations.map((s) => s.name).filter((n) => n !== station.name)] : []
  const trains = names.flatMap((name) => {
    const lines = linesOf(w.trains.get(name) ?? null)
    // 고른 노선을 앞에 둔다. 아직 받지 않은 역은 첫 노선으로 연다.
    const first = pins.stations[name]
    const ordered = first && lines.includes(first) ? [first, ...lines.filter((l) => l !== first)] : lines
    return (ordered.length ? ordered : ['']).map((line) => subwayPage(name, line))
  })
  const stops = stop ? [stop, ...w.stops.filter((s) => s.ars !== stop.ars).map(nearStop)].map(busPage) : []
  return [...(station && stop ? [{ key: 'both', kind: 'both' } as Page] : []), ...trains, ...stops]
}

/** 보던 장. 받기 전과 후에 노선이 달라지므로, 같은 장이 없으면 같은 역의 첫 장을 고른다 */
export function pageAt(pages: Page[], key: string): number {
  const exact = pages.findIndex((p) => p.key === key)
  if (exact >= 0 || !key.startsWith('subway|')) return Math.max(0, exact)
  const station = key.slice(0, key.lastIndexOf('|') + 1)
  return Math.max(0, pages.findIndex((p) => p.key.startsWith(station)))
}

export const NO_TRAINS = '받은 열차 정보가 없습니다'
export const NO_BUSES = '도착 정보가 없습니다'
const orNone = (lines: string[], none: string) => (lines.length ? lines : [none])

/** 상자 폭에 맞게 자른다 */
const fit = (text: string, width = 540) => {
  if (getTextWidth(text) <= width) return text
  const chars = [...text]
  while (chars.length && getTextWidth(`${chars.join('')}…`) > width) chars.pop()
  return `${chars.join('')}…`
}

type State = { now: number; paused: boolean; locating: boolean; empty: string }

function bothView(w: World, pins: Pins, { now, paused }: State): GlassesView {
  const station = pickStation(w, pins)!
  const stop = pickStop(w, pins)!
  const trains = w.trains.get(station.name)
  const buses = w.buses.get(stop.ars)
  const trainError = w.errors.get(`subway|${station.name}`)
  const busError = w.errors.get(`bus|${stop.ars}`)
  const old = (at: number) => now - at >= OLD_MS
  const head = (label: string, at: number | undefined, error: string | undefined) => fit([label, at !== undefined && (error || old(at)) ? `${clock(at)} 정보` : ''].filter(Boolean).join(' · '))
  const top = [head(`지하철 · ${titleOf(station.name)} ${station.line}`.trim(), trains?.at, trainError),
    ...(trains ? orNone(trainLines(trains, station.line, now).slice(0, 2), NO_TRAINS) : [trainError || '받는 중입니다'])]
  const toward = buses?.next?.[0] ? ` (다음 ${buses.next[0]})` : ''
  const bottom = [head(`버스 · ${stop.name}${toward}`, buses?.at, busError),
    ...(buses ? orNone(busLines(stop, buses, now).slice(0, 3), NO_BUSES) : [busError || '받는 중입니다'])]
  const ats = [trains?.at, buses?.at].filter((x): x is number => x !== undefined)
  // 화면이 멈추면 스스로 알릴 수 없어, 더 오래된 쪽의 시각을 늘 제목에 둔다.
  const at = ats.length ? `${clock(Math.min(...ats))} 기준` : ''
  const stale = !!(trainError || busError) || ats.some(old)
  const title = fit(['출근길', at, paused ? '멈춤 · 누르면 새로' : ''].filter(Boolean).join(' · '))
  const lines = (list: string[]) => list.map((x) => fit(oneLine(x))).join('\n')
  return {
    status: title, body: lines([...top, ...bottom]), hint: ' ', hintBright: false,
    layout: {
      key: 'both',
      boxes: [
        { x: 8, y: 4, w: 560, h: 35, text: title, color: stale ? 4 : 2 },
        { x: 8, y: 48, w: 560, h: 96, text: lines(top), border: 1 },
        { x: 8, y: 158, w: 560, h: 124, text: lines(bottom), border: 1 },
      ],
    },
  }
}

export function viewOf(w: World, pins: Pins, key: string, state: State): GlassesView {
  const pages = pagesOf(w, pins)
  const page = pages[pageAt(pages, key)]
  if (!page) return { status: '출근길', body: state.locating ? '가까운 역과 정류장을\n찾는 중입니다' : state.empty, hint: ' ', hintBright: false }
  if (page.kind === 'both') return bothView(w, pins, state)
  if (page.kind === 'subway') {
    const names = [...new Set(pages.flatMap((p) => (p.kind === 'subway' ? [p.station] : [])))]
    return subwayView({ stations: names, station: page.station, line: page.line, board: w.trains.get(page.station) ?? null, now: state.now, error: w.errors.get(`subway|${page.station}`) ?? '', paused: state.paused, locating: state.locating })
  }
  const stops = pages.flatMap((p) => (p.kind === 'bus' ? [p.stop] : []))
  return busView(stops, page.stop.id, w.buses.get(page.stop.ars) ?? null, state.now, w.errors.get(`bus|${page.stop.ars}`) ?? '', state.paused)
}
