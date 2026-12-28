import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { apiNames, createRelay, findStations, nearStations, readAnswer, readTrains } from '../local/relay.ts'
import { allStations, parseState, pickNear } from '../src/saved.ts'
import { glassesView, move, trainLines } from '../src/view.ts'

const sample = readFileSync(new URL('./seoul-sample.json', import.meta.url), 'utf8')
const rows = readAnswer(sample)
/** 받은 응답의 첫 열차 시각(한국 시간) */
const NOW = Date.parse('2026-12-28T16:32:40+09:00')
const row = (o: object) => ({ subwayId: '1002', updnLine: '내선', trainLineNm: '성수행 - 역삼방면', btrainSttus: '일반', lstcarAt: '0', arvlCd: '99', arvlMsg2: '[3]번째 전역 (선릉)', barvlDt: '0', recptnDt: '2026-12-28 16:32:30', ...o })

test('실제 응답: 떠난 열차는 빼고, 도착한 열차만 곧 도착', () => {
  const trains = readTrains(rows, NOW)
  assert.ok(trains.length > 0 && trains.every((t) => t.line !== '공항철도'))
  const at = (sec: number) => readTrains([row({ arvlCd: '1' })], Date.parse('2026-12-28T16:32:30+09:00') + sec * 1000)
  assert.equal(at(10)[0].sec, -10)
  // 2분 넘게 전에 도착한 열차는 이미 갔다.
  assert.deepEqual(at(134), [])
  assert.deepEqual(readTrains([row({ arvlCd: '4' })], Date.parse('2026-12-28T16:36:00+09:00')), [])
})
test('0초는 곧 도착이 아니고, 남은 시간은 만든 때부터 지난 만큼 뺀다', () => {
  const [unknown] = readTrains([row({})], NOW)
  assert.equal(unknown.sec, null)
  assert.equal(unknown.note, '3번째 전역')
  assert.equal(readTrains([row({ barvlDt: '130' })], NOW)[0].sec, 120)
  assert.deepEqual(readTrains([row({ barvlDt: '30', recptnDt: '2026-12-28 16:31:00' })], NOW), [])
  assert.deepEqual(readTrains([row({ barvlDt: '900', recptnDt: '2026-12-28 16:00:00' })], NOW), [])
})
test('결과 없음은 빈 목록, 키 오류와 한도 초과는 구별한다', () => {
  assert.deepEqual(readAnswer('{"status":500,"code":"INFO-200"}'), [])
  for (const [code, want] of [['INFO-100', 'key'], ['ERROR-337', 'quota'], ['ERROR-500', 'upstream']]) assert.throws(() => readAnswer(`{"code":"${code}"}`), { code: want })
  assert.throws(() => readAnswer('<html>'), { code: 'upstream' })
})
test('서버: 역 이름을 바꿔 묻고, 20초 안에는 다시 묻지 않으며, 오류에 키가 섞이지 않는다', async () => {
  const urls: string[] = []
  let now = NOW
  const relay = createRelay(async (url) => { urls.push(url); return new Response(sample) }, () => now)
  const ask = async (path: string, key = 'K') => { const r = await relay(new Request(`http://relay${path}`), key); return { status: r.status, body: await r.text() } }
  await ask(`/arrivals?q=${encodeURIComponent('서울역')}`)
  now += 10_000
  assert.equal(JSON.parse((await ask(`/arrivals?q=${encodeURIComponent('서울역')}`)).body).age, 10_000)
  assert.equal(urls.length, 2)
  assert.match(urls[0], /\/K\/json\/realtimeStationArrival\/0\/100\/%EC%84%9C%EC%9A%B8$/)
  assert.equal((await ask('/arrivals?q=a%2F..')).status, 400)
  assert.equal((await ask('/near?lat=35.1&lon=129')).status, 400)
  const broken = createRelay(async (url) => { throw new Error(url) })
  const answer = await broken(new Request('http://relay/arrivals?q=x'), 'SECRET')
  assert.doesNotMatch(await answer.text(), /SECRET/)
})
test('가까운 역과 검색', () => {
  const table = [{ name: '시청', lat: 37.5657, lon: 126.9771 }, { name: '시청', lat: 37.5658, lon: 126.9772 }, { name: '서울역', lat: 37.5562, lon: 126.9721 }]
  assert.deepEqual(nearStations(37.5657, 126.9771, table).map((x) => x.name), ['시청'])
  assert.equal(nearStations(37.5562, 126.9721, [...table, { name: '서울', lat: 37.5563, lon: 126.9722 }]).length, 1)
  assert.deepEqual(findStations('서울역', table), ['서울역'])
  assert.deepEqual(findStations('강남', table), ['강남'])
  assert.deepEqual(apiNames('서울역'), ['서울', '서울역'])
  assert.deepEqual(apiNames('삼성(무역센터)'), ['삼성'])
  assert.deepEqual(apiNames('광나루(장신대)'), ['광나루(장신대)'])
  assert.deepEqual(apiNames('강남'), ['강남'])
})
test('안경 화면: 방향마다 두 줄, 지나간 열차는 빠진다', () => {
  const trains = readTrains([row({ barvlDt: '130' }), row({ barvlDt: '430' }), row({ updnLine: '외선', trainLineNm: '신도림행 - 교대방면 (급행)', btrainSttus: '급행', barvlDt: '250' })], NOW)
  const board = { at: NOW, trains }
  const soon = readTrains([row({ barvlDt: '310', ordkey: '01003성수0' }), row({ barvlDt: '610', ordkey: '01006성수0' }), row({ arvlCd: '4', arvlMsg2: '전역 진입', ordkey: '01001성수0' })], NOW)
  assert.equal(trainLines({ at: NOW, trains: soon }, '2호선', NOW)[1], '전역 진입 성수 · 5분 성수')
  assert.deepEqual(trainLines(board, '2호선', NOW), ['내선 · 역삼방면', '2분 성수 · 7분 성수', '외선 · 교대방면', '4분 신도림 급행'])
  assert.deepEqual(trainLines(board, '2호선', NOW + 200_000).slice(0, 2), ['내선 · 역삼방면', '3분 성수'])
  const base = { stations: ['강남'], station: '강남', line: '', board, now: NOW, error: '', paused: false, locating: false }
  assert.match(glassesView(base).status, /^강남역 · 2호선 · \d\d:\d\d 기준$/)
  assert.match(glassesView({ ...base, now: NOW + 100_000 }).hint, /오래된/)
  assert.match(glassesView({ ...base, board: { at: NOW, trains: [] } }).body, /없습니다/)
  assert.match(glassesView({ ...base, station: null }).body, /추가/)
  const gone = glassesView({ ...base, line: '신분당' })
  assert.match(gone.status, /신분당/)
  assert.match(gone.body, /없습니다/)
})
test('밀면 노선, 그다음 역. 저장한 역이 가까우면 먼저', () => {
  assert.deepEqual(move(['가', '나'], '가', '2호선', ['2호선', '신분당'], 1), { station: '가', line: '신분당' })
  assert.deepEqual(move(['가', '나'], '가', '신분당', ['2호선', '신분당'], 1), { station: '나', line: '' })
  assert.deepEqual(move(['가', '나'], '가', '2호선', ['2호선'], -1), { station: '나', line: null })
  const state = parseState('{"saved":["나"]}')
  const near = [{ name: '가', dist: 10 }, { name: '나', dist: 90 }]
  assert.equal(pickNear(state, near), '나')
  assert.deepEqual(allStations(state, near), ['나', '가'])
})
