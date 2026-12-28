import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { test } from 'node:test'
import { createRelay, readArrival, readArrivals, readStations } from '../local/relay.ts'
import { createApp } from '../local/server.ts'
import { demoFetch } from '../local/demo.ts'
import type { Bus } from '../src/bus.ts'
import { IDLE_MS, POLL_MS, shouldAsk, TAP_GAP_MS } from '../src/polling.ts'
import { allStops, deleteStop, EMPTY, moveStop, parseState, pickNear, saveStop } from '../src/stops.ts'
import { pieces } from '../src/big.ts'
import { inTurn } from '../src/turn.ts'
import { type Board, busLines, glassesView, OLD_MS } from '../src/view.ts'

const KEY = 'a+b/c=='
const ask = (relay: ReturnType<typeof createRelay>, path: string, key = KEY, method = 'GET') => relay(new Request(`https://r${path}`, { method }), key)
const reply = (body: unknown) => async () => new Response(typeof body === 'string' ? body : JSON.stringify(body))
const ok = (itemList: unknown) => ({ msgHeader: { headerCd: '0' }, msgBody: { itemList } })

test('도착 글을 읽는다', () => {
  const read = (m: string) => { const a = readArrival(m, '0', '0')!; return [a.sec, a.left, a.note] }
  assert.deepEqual(read('3분25초후[2번째 전]'), [205, 2, ''])
  assert.deepEqual(read('99분후[20번째 전]'), [5940, 20, ''])
  assert.deepEqual(read('45초후[1번째 전]'), [45, 1, ''])
  assert.deepEqual(read('곧 도착'), [0, null, ''])
  assert.deepEqual(read('출발대기'), [null, null, '출발대기'])
  assert.deepEqual(read('운행종료'), [null, null, '운행종료'])
  assert.equal(readArrival('', '0', '0'), null)
  assert.equal(readArrival(null, '0', '0'), null)
  assert.equal(readArrival('[막차] 5분10초후[3번째 전]', '0', '1')!.last, true)
  assert.equal(readArrival('5분10초후[3번째 전]', '1', '1')!.full, true)
})
test('같은 노선이 두 번 서면 방향으로 나눈다', () => {
  const item = (staOrd: string, adirection: string, arrmsg1: string) => ({ busRouteId: '7', rtNm: '순환7', staOrd, adirection, arrmsg1 })
  const { buses } = readArrivals([item('3', '가역', '3분0초후[1번째 전]'), item('40', '나역', '9분0초후[5번째 전]'), { busRouteId: '8', rtNm: '8', staOrd: '2', adirection: '다역' }])
  assert.deepEqual(buses.map((b) => [b.id, b.name]), [['7:3', '순환7(가역)'], ['7:40', '순환7(나역)'], ['8', '8']])
  const both = { ...stop, routes: buses.slice(0, 2).map(({ id, name }) => ({ id, name })) }
  assert.deepEqual(busLines(both, { at: T, buses }, T).map((x) => x.split(' · ').slice(0, 2)), [['순환7(가역)', '3분'], ['순환7(나역)', '9분']])
})
test('번호가 없는 정류장은 뺀다', () => {
  assert.deepEqual(readStations([{ arsId: '0', stNm: '가' }, { arsId: ' ', stNm: '나' }, { arsId: '2183', stNm: '다' }, { arsId: '12121', stNm: '라' }, { arsId: '12121', stNm: '라' }]), [{ ars: '02183', name: '다' }, { ars: '12121', name: '라' }])
})
test('서버는 정해 둔 요청만 받고 인증키를 바르게 넣는다', async () => {
  const urls: string[] = []
  const relay = createRelay(async (url) => { urls.push(url); return new Response(JSON.stringify(ok([{ arsId: '12121', stNm: '시험' }]))) })
  for (const path of ['/', '/arrivals?ars=1', '/arrivals?ars=12345%26x', '/stations?q=a', '/other?ars=12121']) assert.equal((await ask(relay, path)).status, 400, path)
  assert.equal((await ask(relay, '/arrivals?ars=12121', KEY, 'POST')).status, 400)
  assert.equal(urls.length, 0)
  assert.deepEqual(await (await ask(relay, '/stations?q=%EC%8B%9C%ED%97%98')).json(), { stations: [{ ars: '12121', name: '시험' }] })
  assert.equal(new URL(urls[0]).searchParams.get('serviceKey'), 'a+b/c==')
  await ask(relay, '/arrivals?ars=12121', 'a%2Bb%2Fc%3D%3D')
  assert.equal(new URL(urls[1]).searchParams.get('serviceKey'), 'a+b/c==')
})
test('같은 정류장은 20초 동안 다시 묻지 않고 지난 시간을 알린다', async () => {
  let calls = 0
  let now = 1000
  const relay = createRelay(async (u) => { calls++; return demoFetch(u) }, () => now)
  assert.equal((await (await ask(relay, '/arrivals?ars=99001')).json()).age, 0)
  now += 15_000
  const again = await (await ask(relay, '/arrivals?ars=99001')).json()
  assert.deepEqual([calls, again.age, again.station, again.next], [1, 15_000, '시험회사앞', ['시험시청']])
  now += 5000
  await ask(relay, '/arrivals?ars=99001')
  assert.equal(calls, 2)
})
test('버스 서버의 오류를 나눠 알리고 인증키를 흘리지 않는다', async () => {
  const code = async (f: Parameters<typeof createRelay>[0]) => { const r = await ask(createRelay(f), '/arrivals?ars=12121'); return [r.status, await r.text(), r.headers.get('access-control-allow-origin')] }
  assert.deepEqual(await code(reply({ error: 'Unauthorized', message: '유효하지 않은 서비스키입니다' })), [503, '{"error":"key"}', '*'])
  assert.deepEqual(await code(reply('LIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS_ERROR')), [503, '{"error":"quota"}', '*'])
  assert.deepEqual(await code(reply('<html>점검 중</html>')), [502, '{"error":"upstream"}', '*'])
  assert.deepEqual(await code(async (url) => { throw new Error(url) }), [502, '{"error":"upstream"}', '*'])
  assert.equal((await code(reply(ok([{ busRouteId: '1', rtNm: '1', stNm: '한도인증아파트' }]))))[0], 200)
  assert.equal((await code(reply({ msgHeader: { headerCd: '4' }, msgBody: { itemList: null } })))[0], 200)
  assert.equal((await code(reply(ok({ busRouteId: '1', rtNm: '1' }))))[0], 200)
})
test('서버는 버스 정보를 주고 앱 밖의 파일은 주지 않는다', async () => {
  const server = createApp(createRelay(demoFetch), KEY)
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  const at = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  assert.equal((await (await fetch(`${at}/relay/arrivals?ars=99001`)).json()).station, '시험회사앞')
  for (const path of ['/..%2fpackage.json', '/%2e%2e/package.json', '/..%2f..%2f..%2fetc/hosts', '/%E0%A4%A', '/없음']) assert.equal((await fetch(at + path)).status, 404, path)
  server.close()
})

const T = new Date(2026, 11, 25, 14, 32).getTime()
const a = (sec: number | null, left: number | null = null, note = '') => ({ sec, left, note, last: false, full: false })
const bus = (id: string, first: Bus['first'], second: Bus['second'] = null): Bus => ({ id, name: `버스${id}`, toward: '', first, second })
const stop = { id: 1, ars: '12121', name: '회사 앞', station: '시험', routes: ['1', '2', '3', '4'].map((id) => ({ id, name: `버스${id}` })) }
const board: Board = { at: T, buses: [bus('1', a(560, 6), a(1300)), bus('2', a(null, null, '운행종료')), bus('3', a(205, 2), a(660)), bus('9', a(10))] }

test('고른 버스만 먼저 오는 차례로 보여 준다', () => {
  assert.deepEqual(busLines(stop, board, T), ['버스3 · 3분 (다음 11분)', '버스1 · 9분 (다음 21분)', '버스2 · 운행종료', '버스4 · 정보 없음'])
  // 시간이 지나면 줄어들고, 정거장 수는 오래되면 뺀다
  assert.equal(busLines(stop, board, T + 150_000)[0], '버스3 · 곧 도착 (다음 8분)')
  assert.equal(busLines(stop, board, T + 300_000)[0], '버스3 · 지나갔을 수 있음 (다음 6분)')
})
test('받은 때와 오래된 정보를 알린다', () => {
  const two = [stop, { ...stop, id: 2 }]
  const v = (now: number, error = '', paused = false) => { const x = glassesView(two, 1, board, now, error, paused); return [x.status, x.hint, x.hintBright] }
  assert.deepEqual(v(T), ['1/2 · 회사 앞 · 14:32 기준', ' ', false])
  assert.deepEqual(v(T + OLD_MS), ['1/2 · 회사 앞 · 14:32 기준', '1/2 · 회사 앞 · 14:32 오래된 정보', true])
  assert.deepEqual(v(T + OLD_MS, '내 서버에 연결되지 않습니다').slice(1), ['1/2 · 14:32 정보 · 내 서버에 연결되지 않습니다', true])
  assert.deepEqual(v(T + OLD_MS, '', true).slice(1), ['1/2 · 회사 앞 · 14:32 멈춤 · 누르면 새로', true])
  assert.match(glassesView([], null, null, T, '', false).body, /추가하세요/)
  assert.equal(glassesView(two, 1, null, T, '내 서버에 연결되지 않습니다', false).body, '내 서버에 연결되지 않습니다\n누르면 다시 받기')
  const many = { ...stop, routes: Array.from({ length: 8 }, (_, i) => ({ id: String(i), name: `버스${i}` })) }
  const x = glassesView([many], 1, board, T, '', false)
  assert.deepEqual([x.body.split('\n').length, x.body.split('\n')[2]], [3, '그 밖에 6대'])
  // 이름이 길어도 받은 시각은 잘리지 않는다
  assert.match(glassesView([{ ...stop, name: '아주 긴 정류장 이름 '.repeat(8) }], 1, board, T, '', false).status, /\.\.\. · 14:32 기준$/)
})
test('새로 받는 때', () => {
  assert.equal(shouldAsk(0, undefined, -IDLE_MS, false), true)
  assert.equal(shouldAsk(POLL_MS - 1, 0, 0, false), false)
  assert.equal(shouldAsk(POLL_MS, 0, 0, false), true)
  assert.equal(shouldAsk(IDLE_MS, 0, 0, false), false)
  assert.equal(shouldAsk(TAP_GAP_MS - 1, 0, 0, true), false)
  assert.equal(shouldAsk(TAP_GAP_MS, 0, 0, true), true)
})
test('정류장 저장', () => {
  const { id: _, ...rest } = stop
  let s = saveStop(EMPTY, null, rest).state
  s = saveStop(s, null, { ...rest, name: '집 앞' }).state
  assert.deepEqual(moveStop(s, 2, -1).stops.map((x) => x.name), ['집 앞', '회사 앞'])
  assert.equal(moveStop(s, 1, -1), s)
  assert.equal(saveStop(s, 1, { ...rest, name: '일터' }).state.stops[0].name, '일터')
  assert.deepEqual(deleteStop(s, 1).stops.map((x) => x.id), [2])
  assert.deepEqual(parseState(JSON.stringify(s)), s)
  assert.throws(() => parseState('{}'))
})
test('가까운 정류장을 거리 차례로 주고, 엉뚱한 위치는 받지 않는다', async () => {
  const urls: string[] = []
  const items = [{ arsId: '12122', stationNm: '나', dist: '120.6' }, { arsId: '0', stationNm: '차고지', dist: '5' }, { arsId: '12121', stationNm: '가', dist: '40' }]
  const relay = createRelay(async (url) => { urls.push(url); return new Response(JSON.stringify(ok(items))) })
  for (const q of ['', '?x=0&y=0', '?x=127&y=35.1', '?x=a&y=37.5', '?x=127.0']) assert.equal((await ask(relay, `/near${q}`)).status, 400, q)
  assert.equal(urls.length, 0)
  assert.deepEqual(await (await ask(relay, '/near?x=126.977912&y=37.566345')).json(), { stations: [{ ars: '12121', name: '가', dist: 40 }, { ars: '12122', name: '나', dist: 121 }] })
  const sent = new URL(urls[0]).searchParams
  assert.deepEqual([sent.get('tmX'), sent.get('tmY')], ['126.9779', '37.5663'])
})
test('저장한 정류장이 가까우면 먼저, 아니면 가장 가까운 정류장을 모든 버스와 방향으로 보여 준다', () => {
  const near = [{ ars: '99999', name: '새 정류장', dist: 30 }, { ars: '12121', name: '시험', dist: 80 }]
  const s = { stops: [stop] }
  assert.equal(pickNear(s, near), 1)
  assert.equal(pickNear(EMPTY, near), -99999)
  assert.equal(pickNear(s, []), null)
  assert.deepEqual(allStops(s, near).map((x) => x.id), [1, -99999])
  const v = glassesView(allStops(EMPTY, near), -99999, { ...board, next: ['시청'] }, T, '', false)
  assert.equal(v.status, '1/2 · 새 정류장 (다음 시청) · 14:32 기준')
  assert.equal(v.body.split('\n').length, 3)
  assert.match(glassesView([], null, null, T, '', false, true).body, /찾는 중/)
})
test('먼저 오는 두 대를 크게 보여 주고, 오래되면 글로만 보여 준다', () => {
  const v = glassesView([stop], 1, board, T, '', false)
  assert.deepEqual(v.big!.items, [
    { title: '버스3', value: '3분', notes: ['2정거장 전', '다음 11분'] },
    { title: '버스1', value: '9분', notes: ['6정거장 전', '다음 21분'] },
  ])
  assert.equal(v.big!.body, '버스2 · 운행종료\n버스4 · 정보 없음')
  assert.equal(glassesView([stop], 1, board, T + OLD_MS, '', false).big, undefined)
  const none: Board = { at: T, buses: [bus('1', a(null, null, '운행종료'))] }
  assert.equal(glassesView([stop], 1, none, T, '', false).big, undefined)
  assert.deepEqual(pieces('1시간 23분'), ['1', '시간 ', '23', '분'])
})
test('안경 호출은 한 번에 하나씩, 실패해도 이어진다', async () => {
  let now = 0
  let most = 0
  const slow = async (value: unknown) => { most = Math.max(most, ++now); await new Promise((r) => setTimeout(r, 5)); now--; if (value === 'fail') throw new Error('실패'); return value }
  const bridge = inTurn({ updateImageRawData: slow, setLocalStorage: slow, textContainerUpgrade: slow, getAppLocation: async () => 'here' } as never)
  const calls = [bridge.updateImageRawData('fail' as never), bridge.setLocalStorage('a', 'b'), bridge.textContainerUpgrade('c' as never)]
  assert.equal(await bridge.getAppLocation(), 'here')
  assert.deepEqual((await Promise.allSettled(calls)).map((x) => x.status), ['rejected', 'fulfilled', 'fulfilled'])
  assert.equal(most, 1)
})
test('지나갔을 수 있는 버스는 글로 남고, 크게 나온 버스는 두 번 나오지 않는다', () => {
  const v = glassesView([stop], 1, { at: T, buses: [bus('1', a(0)), bus('3', a(300))] }, T + 80_000, '', false)
  assert.deepEqual(v.big!.items.map((x) => x.title), ['버스3'])
  assert.match(v.big!.body, /^버스1 · 지나갔을 수 있음/)
  assert.doesNotMatch(v.big!.body, /버스3/)
})
