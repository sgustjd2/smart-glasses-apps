import assert from 'node:assert/strict'
import test from 'node:test'
import { demoAir, demoForecast } from '../local/demo.ts'
import { addAir, createRelay, readForecast } from '../local/relay.ts'
import { advice, dustLine, gradesOf, needsMask } from '../src/air.ts'
import type { Forecast } from '../src/forecast.ts'
import { glassesView, move, summary } from '../src/view.ts'

const HOUR = 3_600_000
const now = new Date(2026, 11, 28, 19, 30).getTime()
const top = new Date(2026, 11, 28, 20, 0).getTime()
/** mm[0]은 20시까지(19~20시)의 양 */
const forecast = (mm: number[], more: Partial<Forecast> = {}, chance = 10): Forecast =>
  ({ temp: 3, wet: false, snow: false, hours: mm.map((v, i) => ({ end: top + i * HOUR, temp: 2, mm: v, snow: false, chance })), ...more })

test('값은 그 시각까지 한 시간의 것이라 시작 시각을 한 시간 당긴다', () => {
  assert.equal(summary(forecast([0, 0, 1.2]), now).head, '21시쯤부터 비')
  assert.equal(summary(forecast([1, 0]), now).head, '1시간 안에 비')
  assert.equal(summary(forecast([0, 0, 0, 0, 0, 0.5]), now).head, '내일 0시쯤부터 비')
})

test('지난 시간은 보지 않는다', () => {
  const f = forecast([0, 0])
  f.hours.unshift({ end: top - HOUR, temp: 2, mm: 5, snow: false, chance: 90 })
  const s = summary(f, now)
  assert.deepEqual([s.head, s.chance, s.umbrella], ['2시간 동안 비 소식 없음', 10, false])
})

test('지금 올 때는 언제 그치는지, 눈은 눈으로, 확률만 높으면 올 수도', () => {
  assert.equal(summary(forecast([1, 1, 0], { wet: true }), now).head, '지금 비가 옵니다\n21시쯤 그칠 듯')
  assert.equal(summary(forecast([0, 0], { wet: true, snow: true }), now).head, '지금 눈이 옵니다\n곧 그칠 듯합니다')
  assert.equal(summary(forecast([1, 1], { wet: true }), now).head, '지금 비가 옵니다\n한동안 계속됩니다')
  assert.equal(summary(forecast([0, 0], {}, 70), now).head, '비가 올 수도 있습니다')
})

test('안경 글은 세 줄을 넘지 않고, 밀면 시간별이 나온다', () => {
  const base = { board: { at: now, forecast: forecast([0, 0, 1, 0, 0, 0, 0], { wet: false }) }, now, error: '', paused: false, locating: false }
  assert.equal(glassesView({ ...base, page: 0 }).body, '21시쯤부터 비\n지금 3도 · 강수 확률 최대 10%\n우산 챙기세요')
  assert.equal(glassesView({ ...base, page: 1 }).body.split('\n')[2], '21시 · 2도 · 10% · 비 1.0mm')
  assert.ok(glassesView({ ...base, board: { at: now, forecast: forecast([1], { wet: true }) }, page: 0 }).body.split('\n').length <= 3)
  assert.equal(move(0, -1), 2)
  assert.equal(glassesView({ ...base, board: null, page: 0, error: '예보 서버가 답하지 않습니다' }).body, '예보 서버가 답하지 않습니다')
})

test('빈 값은 건너뛰고, 위치는 줄여서 보내고, 잠깐 기억한다', async () => {
  const data = demoForecast(now)
  ;(data.hourly.precipitation as (number | null)[])[0] = null
  assert.equal(readForecast(JSON.stringify(data)).hours.length, 13)
  assert.equal(readForecast(JSON.stringify(demoForecast(now))).hours[3].temp, data.hourly.temperature_2m[2])
  assert.throws(() => readForecast('{"error":true}'), { code: 'upstream' })
  const asked: string[] = []
  const relay = createRelay(async (url) => { asked.push(url); return new Response(JSON.stringify(data)) })
  await relay(new Request('http://relay/forecast?lat=37.56654&lon=126.97804'))
  await relay(new Request('http://relay/forecast?lat=37.5701&lon=126.9812'))
  // 날씨와 대기질을 한 번씩만 묻는다.
  assert.equal(asked.length, 2)
  assert.match(asked[0], /latitude=37\.57&longitude=126\.98/)
  assert.equal((await relay(new Request('http://relay/forecast?lat=&lon=1'))).status, 400)
})

test('먼지 등급의 경계와 마스크 안내', () => {
  assert.deepEqual(gradesOf({ pm10: 30, pm25: 16 }), { pm10: '좋음', pm25: '보통' })
  assert.deepEqual(gradesOf({ pm10: 81, pm25: 76 }), { pm10: '나쁨', pm25: '매우나쁨' })
  assert.equal(dustLine({ pm10: 50, pm25: 20 }), '미세·초미세 보통')
  assert.equal(needsMask({ pm10: 80, pm25: 35 }), false)
  assert.equal(advice(true, { pm10: 81, pm25: 1 }), '우산과 마스크 챙기세요')
  assert.equal(advice(false, undefined), '')
})

test('먼지는 시작 시각의 값을 붙이고, 못 받아도 비 예보는 남는다', async () => {
  const base = readForecast(JSON.stringify(demoForecast(now)))
  const f = addAir(base, JSON.stringify(demoAir(now)))
  assert.deepEqual(f.air, { pm10: 95, pm25: 28 })
  assert.deepEqual(f.hours[0].air, { pm10: 95, pm25: 28 })
  assert.deepEqual(f.hours[1].air, { pm10: 89, pm25: 26 })
  assert.equal(addAir(base, 'null').air, undefined)
  assert.equal(addAir(base, '').air, undefined)
  const relay = createRelay(async (url) => {
    if (url.includes('air-quality')) throw new Error('끊김')
    return new Response(JSON.stringify(demoForecast(now)))
  })
  const answer = await relay(new Request('http://relay/forecast?lat=1&lon=1'))
  assert.equal(answer.status, 200)
  assert.equal((await answer.json() as Forecast).air, undefined)
})

test('먼지가 있어도 안경의 상자는 네 줄, 본문은 다섯 줄을 넘지 않는다', () => {
  const air = { pm10: 200, pm25: 50 }
  for (const f of [forecast([1, 1, 0], { wet: true, air }), forecast([0, 0, 1], { air }), forecast([0, 0], { air })]) {
    const view = glassesView({ board: { at: now, forecast: f }, page: 0, now, error: '', paused: false, locating: false })
    assert.ok(view.body.split('\n').length <= 5)
    assert.match(view.body, /미세 매우나쁨 · 초미세 나쁨\n.*마스크/)
    assert.ok(view.layout!.boxes[1].text.split('\n').length <= 4)
  }
})
