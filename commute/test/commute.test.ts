import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { AddressInfo } from 'node:net'
import { demoFetch as demoBus } from '../../bus-arrival/local/demo.ts'
import { createRelay as busRelay } from '../../bus-arrival/local/relay.ts'
import { demoFetch as demoSubway } from '../../subway-arrival/local/demo.ts'
import { createRelay as subwayRelay } from '../../subway-arrival/local/relay.ts'
import { createApp, type Keys } from '../local/server.ts'
import { NO_PINS, pageAt, pagesOf, parsePins, pinStation, pinStop, viewOf, type World } from '../src/commute.ts'

const keys: Keys = { bus: 'demo' }
const app = createApp({ subway: subwayRelay(demoSubway), bus: busRelay(demoBus) }, keys)
await new Promise<void>((done) => app.listen(0, '127.0.0.1', done))
test.after(() => app.close())
const get = async (path: string) => { const r = await fetch(`http://127.0.0.1:${(app.address() as AddressInfo).port}${path}`); return { status: r.status, body: await r.json() as any } }

const trains = (await (await subwayRelay(demoSubway)(new Request('http://x/arrivals?q=%EA%B0%95%EB%82%A8'), 'demo')).json() as any).trains
const buses = (await (await busRelay(demoBus)(new Request('http://x/arrivals?ars=99001'), 'demo')).json() as any)
const NOW = Date.now()
const state = { now: NOW, paused: false, locating: false, empty: '없음' }
const world = (): World => ({
  stations: [{ name: '강남', dist: 100 }, { name: '역삼', dist: 700 }],
  stops: [{ ars: '99001', name: '시험회사앞', dist: 40 }, { ars: '99002', name: '시험회사앞', dist: 100 }],
  trains: new Map([['강남', { at: NOW, trains }]]),
  buses: new Map([['99001', { at: NOW, buses: buses.buses, next: buses.next }]]),
  errors: new Map(),
})

test('키가 있는 쪽만 답하고, 나중에 넣은 키도 쓴다', async () => {
  assert.deepEqual(await get('/subway/near?lat=37.4979&lon=127.0276'), { status: 503, body: { error: 'nokey' } })
  assert.equal((await get('/bus/arrivals?ars=99001')).status, 200)
  keys.subway = 'demo'
  assert.equal((await get('/subway/arrivals?q=%EA%B0%95%EB%82%A8')).status, 200)
})

test('둘 다 있으면 한 화면에 함께, 밀면 노선과 정류장이 차례로', () => {
  const w = world()
  const pages = pagesOf(w, NO_PINS)
  assert.equal(pages[0].key, 'both')
  assert.deepEqual(pages.filter((p) => p.kind === 'bus').map((p) => p.key), ['bus|99001', 'bus|99002'])
  const view = viewOf(w, NO_PINS, '', state)
  const [title, top, bottom] = view.layout!.boxes
  assert.match(title.text, /^출근길 · \d\d:\d\d 기준$/)
  assert.match(top.text, /^지하철 · 강남역 /)
  assert.match(bottom.text, /^버스 · 시험.+ \(다음 시험시청\)$/)
  assert.equal(view.layout!.pics!.length, 4)
  assert.ok(view.layout!.pics!.every((p) => p.w <= 288 && p.h <= 144 && p.x + p.w <= 576 && p.y + p.h <= 288))
  assert.equal(view.plain!.boxes.length, 3)
  const later = viewOf(w, NO_PINS, '', { ...state, now: NOW + 100_000 })
  assert.equal(later.layout!.pics, undefined)
  assert.ok(view.layout!.boxes.every((b) => b.y + b.h <= 288))
  assert.match(viewOf(w, NO_PINS, 'subway|역삼|', state).body, /받는 중/)
})

test('한쪽만 있으면 그쪽의 큰 화면, 없으면 까닭', () => {
  const bus = { ...world(), stations: [] }
  assert.equal(viewOf(bus, NO_PINS, '', state).layout!.key.startsWith('bus|'), true)
  const subway = { ...world(), stops: [] }
  assert.match(viewOf(subway, NO_PINS, '', state).layout!.key, /^강남\|/)
  assert.equal(viewOf({ ...world(), stations: [], stops: [] }, NO_PINS, '', state).body, '없음')
})

test('고른 곳이 가까우면 먼저 나오고, 받지 못하면 받은 때를 밝힌다', () => {
  const w = world()
  const pins = pinStop(pinStation(NO_PINS, '강남', '신분당'), '99002')
  assert.deepEqual(pagesOf(w, pins).map((p) => p.key).filter((k) => k !== 'both').slice(0, 1), ['subway|강남|신분당'])
  assert.match(viewOf(w, pins, '', state).body, /신분당/)
  assert.deepEqual(pagesOf(w, pins).filter((p) => p.kind === 'bus')[0].key, 'bus|99002')
  w.errors.set('subway|강남', '내 서버에 연결되지 않습니다')
  const view = viewOf(w, NO_PINS, '', state)
  assert.match(view.layout!.boxes[1].text, /\d\d:\d\d 정보/)
  assert.equal(view.layout!.boxes[0].color, 4)
  assert.deepEqual(parsePins('망가진 값'), NO_PINS)
})

test('받기 전에 연 역은 받은 뒤에도 그 역이고, 열차나 버스가 없으면 알린다', () => {
  const w = world()
  assert.equal(viewOf(w, NO_PINS, 'subway|역삼|', state).status.includes('역삼'), true)
  w.trains.set('역삼', { at: NOW, trains })
  const pages = pagesOf(w, NO_PINS)
  assert.match(pages[pageAt(pages, 'subway|역삼|')].key, /^subway\|역삼\|.+/)
  assert.match(viewOf(w, NO_PINS, 'subway|역삼|', state).layout!.key, /^역삼\|/)
  w.trains.set('강남', { at: NOW, trains: [] })
  w.buses.set('99001', { at: NOW, buses: [], next: [] })
  const [, top, bottom] = viewOf(w, NO_PINS, '', state).layout!.boxes
  assert.match(top.text, /받은 열차 정보가 없습니다/)
  assert.match(bottom.text, /도착 정보가 없습니다/)
})

test('긴 정류장 이름은 줄이고 방향을 남기며, 같은 번호의 방향을 적는다', () => {
  const w = world()
  w.stops = [{ ars: '99001', name: '아주긴이름의시험아파트정문앞사거리', dist: 40 }]
  w.buses = new Map([['99001', { at: NOW, next: ['시청'], buses: w.buses.get('99001')!.buses.slice(0, 2).map((b, i) => ({ ...b, name: `472(${['가', '나'][i]}방면)` })) }]])
  const view = viewOf(w, NO_PINS, '', state)
  assert.ok(view.layout!.boxes.some((b) => /^버스 · .+… \(다음 시청\)$/.test(b.text)))
  const drawn = JSON.stringify(view.layout!.pics)
  assert.ok(drawn.includes('가방면') && drawn.includes('나방면'))
})
