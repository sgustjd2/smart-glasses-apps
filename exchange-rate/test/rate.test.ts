import assert from 'node:assert/strict'
import test from 'node:test'
import { demoFetch } from '../local/demo.ts'
import { createRelay, readRates } from '../local/relay.ts'
import { byZone, chosen } from '../src/rates.ts'
import { glassesView, move, unitOf } from '../src/view.ts'

test('원화 값으로 뒤집고, 실패한 답은 버린다', () => {
  const rates = readRates(JSON.stringify({ result: 'success', time_last_update_unix: 100, rates: { KRW: 1400, JPY: 175, BAD: 0 } }))
  assert.deepEqual(rates, { at: 100_000, won: { KRW: 1, JPY: 8 } })
  assert.throws(() => readRates(JSON.stringify({ result: 'success', time_last_update_unix: 100, rates: { JPY: 175 } })), { code: 'upstream' })
  assert.throws(() => readRates('{"result":"error"}'), { code: 'upstream' })
})

test('가장 작은 금액은 통화에 맞춘다', () => {
  assert.deepEqual([unitOf(8.242), unitOf(1450), unitOf(1 / 18), unitOf(5), unitOf(4700)], [100, 1, 10_000, 100, 1])
})

test('시간대로 고르고, 고른 것이 먼저이며, 한국에서는 달러', () => {
  assert.equal(byZone('Asia/Tokyo')?.code, 'JPY')
  assert.equal(byZone('Asia/Seoul'), undefined)
  assert.equal(chosen('', 'Asia/Ho_Chi_Minh').code, 'VND')
  assert.equal(chosen('THB', 'Asia/Tokyo').code, 'THB')
  assert.equal(chosen('', 'Asia/Seoul').code, 'USD')
})

test('안경 글은 네 줄이고 밀면 큰 금액', () => {
  const base = { currency: chosen('JPY', ''), rates: { at: new Date(2026, 11, 28).getTime(), won: { JPY: 8.242 } }, now: new Date(2026, 11, 28, 12).getTime(), error: '' }
  const first = glassesView({ ...base, page: 0 })
  assert.equal(first.status, '일본 엔 · 12/28 환율')
  assert.equal(first.body, '100엔 = 824원\n500엔 = 4,121원\n1,000엔 = 8,242원\n5,000엔 = 41,210원')
  assert.equal(glassesView({ ...base, page: move(0) }).body.split('\n')[0], '10,000엔 = 82,420원')
  assert.equal(glassesView({ ...base, currency: chosen('THB', ''), page: 0 }).body, '이 통화의 환율이 없습니다')
  assert.ok(glassesView({ ...base, now: base.now + 4 * 86_400_000, page: 0 }).hintBright)
})

test('몇 시간은 다시 묻지 않고, 함께 온 요청은 한 번만', async () => {
  let asked = 0
  const relay = createRelay(async () => { asked++; return demoFetch() })
  const get = () => relay(new Request('http://relay/rates'))
  await Promise.all([get(), get()])
  await get()
  assert.equal(asked, 1)
  assert.equal((await relay(new Request('http://relay/x'))).status, 400)
})
