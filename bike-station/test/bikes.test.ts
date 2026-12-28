import assert from 'node:assert/strict'
import test from 'node:test'
import { DEMO_ROWS, demoFetch } from '../local/demo.ts'
import { createRelay, findStations, readAnswer, readRacks } from '../local/relay.ts'
import { addStation, allStations, EMPTY, parseState, pickNear, removeStation } from '../src/saved.ts'
import { getTextWidth } from '@evenrealities/pretext'
import { bikesText, glassesView, move } from '../src/view.ts'

const get = async (relay: ReturnType<typeof createRelay>, path: string, key = 'k') => {
  const response = await relay(new Request(`http://relay${path}`), key)
  return { status: response.status, body: await response.json() }
}
const page = (rows: object[]) => new Response(JSON.stringify({ rentBikeStatus: { list_total_count: rows.length, RESULT: { CODE: 'INFO-000' }, row: rows } }))

test('번호를 떼고, 모르는 수는 0대와 구별한다', () => {
  const [a, b] = readRacks([{ stationId: 'A', stationName: '102. 망원역 1번출구 앞', parkingBikeTotCnt: '19' }, { stationId: 'B', stationName: '번호 없는 곳', parkingBikeTotCnt: '' }])
  assert.deepEqual([a.name, a.bikes, b.name, b.bikes], ['망원역 1번출구 앞', 19, '번호 없는 곳', null])
  assert.equal(bikesText(0), '자전거 0대')
  assert.equal(bikesText(null), '정보 없음')
})

test('XML로 온 오류를 알아본다', () => {
  assert.throws(() => readAnswer('<RESULT><CODE>INFO-100</CODE><MESSAGE>x</MESSAGE></RESULT>'), { code: 'key' })
  assert.throws(() => readAnswer('<html>점검</html>'), { code: 'upstream' })
  assert.deepEqual(readAnswer(JSON.stringify({ RESULT: { CODE: 'INFO-200' } })), [])
})

test('1000건씩 끝까지 받고, 함께 온 요청은 한 번만 받는다', async () => {
  const rows = Array.from({ length: 1500 }, (_, i) => ({ stationId: `S${i}`, stationName: `곳 ${i}`, parkingBikeTotCnt: '1', stationLatitude: '37.5', stationLongitude: '127.0' }))
  const asked: string[] = []
  const relay = createRelay(async (url) => { const from = Number(url.split('/bikeList/')[1].split('/')[0]); asked.push(String(from)); return page(rows.slice(from - 1, from + 999)) })
  const [a, b] = await Promise.all([get(relay, '/bikes?id=S1499'), get(relay, '/bikes?id=S0')])
  assert.equal(a.body.stations[0].id, 'S1499')
  assert.equal(b.body.stations.length, 1)
  assert.deepEqual(asked, ['1', '1001'])
})

test('한 쪽이라도 실패하면 일부만 기억하지 않고, 오류에 키를 담지 않는다', async () => {
  const full = Array.from({ length: 1000 }, (_, i) => ({ stationId: `S${i}`, stationName: 'x', parkingBikeTotCnt: '1' }))
  let fail = true
  const relay = createRelay(async (url) => {
    if (url.includes('/1001/') && fail) throw new Error(url)
    return page(url.includes('/1001/') ? [] : full)
  })
  const first = await get(relay, '/bikes?id=S1', 'SECRET')
  assert.equal(first.status, 502)
  assert.ok(!JSON.stringify(first.body).includes('SECRET'))
  fail = false
  assert.equal((await get(relay, '/bikes?id=S1')).status, 200)
})

test('가까운 곳부터 1km 안만, 서울 밖 좌표는 받지 않는다', async () => {
  const relay = createRelay(demoFetch)
  const near = await get(relay, '/near?lat=37.5663&lon=126.9775')
  assert.deepEqual(near.body.stations.map((s: { id: string }) => s.id), ['DEMO-1', 'DEMO-3', 'DEMO-2'])
  assert.equal(near.body.stations[0].dist, 0)
  assert.equal((await get(relay, '/near?lat=35.1&lon=129.0')).status, 400)
  assert.deepEqual(findStations('시청역1번', readRacks(DEMO_ROWS)).map((s) => s.id), ['DEMO-1'])
})

test('가까운 곳이 먼저이고 저장한 곳은 그 뒤에 한 번만', () => {
  const state = addStation(addStation(EMPTY, { id: 'far', name: '먼 곳' }), { id: 'b', name: '둘째' })
  const near = [{ id: 'a', name: '첫째', bikes: 1, dist: 10 }, { id: 'b', name: '둘째', bikes: 2, dist: 20 }]
  assert.deepEqual(allStations(state, near).map((s) => s.id), ['a', 'b', 'far'])
  assert.equal(pickNear(state, near), 'b')
  assert.equal(move(allStations(state, near), 'far', 1), 'a')
  assert.deepEqual(removeStation(state, 'far').saved, [{ id: 'b', name: '둘째' }])
  assert.deepEqual(parseState(JSON.stringify(state)), state)
})

test('긴 이름은 자르고 자전거 수와 거리는 남긴다', () => {
  const name = '가'.repeat(47)
  const base = { stations: [{ id: 'a', name }], id: 'a', dists: new Map([['a', 80]]), now: 0, error: '', paused: false, locating: false }
  const view = glassesView({ ...base, board: { at: 0, counts: new Map([['a', 7]]) } })
  const [first, second] = view.body.split('\n')
  assert.ok(first.endsWith('…') && getTextWidth(first) <= 560)
  assert.equal(second, '자전거 7대 · 80m')
  assert.equal(glassesView({ ...base, board: { at: 0, counts: new Map([['a', null]]) } }).body.split('\n')[1], '정보 없음 · 80m')
  assert.equal(glassesView({ ...base, stations: [], id: null, board: null, error: '서버의 인증키를 확인해야 합니다' }).body, '서버의 인증키를 확인해야 합니다')
  assert.match(glassesView({ ...base, now: 200_000, board: { at: 0, counts: new Map() } }).hint, /오래된/)
})
