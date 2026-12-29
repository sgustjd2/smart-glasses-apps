// 폰 화면. 지하철과 버스를 위아래로 보고, 먼저 볼 곳을 고른다.
import { busLines } from '../../bus-arrival/src/view.ts'
import { clock, type GlassesView, linesOf, titleOf, trainLines } from '../../subway-arrival/src/view.ts'
import { NO_BUSES, NO_TRAINS, pickStation, pickStop, pinStation, pinStop, type Pins, type World } from './commute.ts'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const setText = (id: string, text: string) => { if ($(id).textContent !== text) $(id).textContent = text }
const make = (tag: string, className: string, ...children: (Node | string)[]) => {
  const el = document.createElement(tag)
  el.className = className
  el.append(...children)
  return el
}
/** 내용이 바뀔 때만 다시 그려, 누르던 자리를 잃지 않게 한다 */
function paint(id: string, key: unknown, children: () => Node[]) {
  const el = $(id)
  const next = JSON.stringify(key)
  if (el.dataset.key === next) return
  el.dataset.key = next
  const focused = (document.activeElement as HTMLElement | null)?.dataset.id
  el.replaceChildren(...children())
  if (focused) el.querySelector<HTMLElement>(`[data-id="${focused}"]`)?.focus({ preventScroll: true })
}
function chip(text: string, pressed: boolean, onClick: () => void) {
  const b = make('button', 'btn chip', text) as HTMLButtonElement
  b.type = 'button'
  b.dataset.id = text
  b.setAttribute('aria-pressed', String(pressed))
  b.addEventListener('click', onClick)
  return make('li', '', b)
}
/** 왼쪽은 어디행, 오른쪽은 남은 시간 */
const rows = (lines: string[]) => lines.map((line) => {
  const at = line.indexOf(' · ')
  return make('li', 'item', make('div', 'item-main', make('div', 'sub', line.slice(0, at)), make('div', 'title', line.slice(at + 3))))
})

export function createPhone(host: { getPins(): Pins; choose(pins: Pins): void }) {
  $('app').hidden = false
  return {
    render(world: World, pins: Pins, view: GlassesView) {
      const now = Date.now()
      const station = pickStation(world, pins)
      const stop = pickStop(world, pins)
      const trains = station ? world.trains.get(station.name) : undefined
      const buses = stop ? world.buses.get(stop.ars) : undefined

      $('empty').hidden = !!(station || stop)
      setText('empty', station || stop ? '' : view.body.replaceAll('\n', ' '))

      const trainLost = world.errors.get('near|subway') ?? ''
      const busLost = world.errors.get('near|bus') ?? ''
      $('subway').hidden = !station && !trainLost
      if (!station) {
        setText('subway-title', '찾지 못함')
        setText('subway-at', '')
        setText('subway-note', trainLost)
        $('subway-list').hidden = true
      }
      if (station) {
        const error = world.errors.get(`subway|${station.name}`) ?? ''
        setText('subway-title', titleOf(station.name))
        setText('subway-at', trains ? `${clock(trains.at)} 기준` : '')
        const list = trains ? trainLines(trains, station.line, now) : []
        setText('subway-note', error || (trains ? (list.length ? '' : NO_TRAINS) : '받는 중입니다.'))
        paint('subway-list', list, () => rows(list))
        $('subway-list').hidden = !list.length
        const lines = linesOf(trains ?? null)
        paint('subway-stations', [world.stations, station], () => world.stations.length < 2 ? [] : world.stations.map((s) =>
          chip(`${titleOf(s.name)} ${s.dist}m`, s.name === station.name, () => host.choose(pinStation(host.getPins(), s.name, host.getPins().stations[s.name] ?? '')))))
        paint('subway-lines', [lines, station], () => lines.length < 2 ? [] : lines.map((line) =>
          chip(line, line === station.line, () => host.choose(pinStation(host.getPins(), station.name, line)))))
      }

      $('bus').hidden = !stop && !busLost
      if (!stop) {
        setText('bus-title', '찾지 못함')
        setText('bus-at', '')
        setText('bus-note', busLost)
        $('bus-list').hidden = true
      }
      if (stop) {
        const error = world.errors.get(`bus|${stop.ars}`) ?? ''
        setText('bus-title', stop.name)
        setText('bus-at', buses ? `${clock(buses.at)} 기준` : '')
        const list = buses ? busLines(stop, buses, now).slice(0, 5) : []
        setText('bus-note', error || (buses ? (!list.length ? NO_BUSES : buses.next?.[0] ? `다음 정류장 ${buses.next[0]}` : '') : '받는 중입니다.'))
        paint('bus-list', list, () => rows(list))
        $('bus-list').hidden = !list.length
        paint('bus-stops', [world.stops, stop.ars], () => world.stops.length < 2 ? [] : world.stops.map((s) =>
          chip(`${s.name} ${s.dist}m`, s.ars === stop.ars, () => host.choose(pinStop(host.getPins(), s.ars)))))
      }
    },
    saved(ok: boolean) {
      setText('save-status', ok ? '' : '폰에 저장하지 못했습니다. 앱을 닫으면 방금 고른 것이 사라질 수 있습니다.')
    },
  }
}
