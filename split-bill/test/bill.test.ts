import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { request } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createApi } from '../local/api.ts'
import { readCard } from '../local/card.ts'
import { createApp } from '../local/server.ts'
import { autoFill, type Bill, EMPTY, fromPayment, message, newPayment, parseBill, readWon, split, UNITS, withPeople } from '../src/bill.ts'
import { createFlow } from '../src/flow.ts'
import { glassesView } from '../src/view.ts'

const bill = (total: number, people: number, unit = 100): Bill => ({ total, people, unit, paidAt: 0, touchedAt: 0 })
const MIN = 60_000
const NOW = 1_800_000_000_000
const CARD = '[Web발신]\n신한카드(1234)승인 홍*동 84,000원(일시불)12/25 19:32 시험고기집 누적1,234,567원'

test('금액을 읽는다', () => {
  for (const [raw, n] of [['84000', 84000], ['84,000원', 84000], ['8만4천원', 84000], ['8만 4천', 84000], ['만원', 10000], ['1만2천5백원', 12500], ['3.5만원', 35000], ['8만4000원', 84000], ['1만500', 10500]] as const) assert.equal(readWon(raw), n, raw)
  for (const raw of ['', '원', '0', '-500', '12a', '약 3만', '999999999999']) assert.equal(readWon(raw), null, raw)
})
test('나눈 금액을 더하면 언제나 총액이고 계산한 사람이 더 적게 내지 않는다', () => {
  for (const total of [1, 999, 1000, 84000, 100001, 99999999]) for (const people of [2, 3, 7, 99]) for (const unit of UNITS) {
    const { each, payer } = split(bill(total, people, unit))
    assert.equal(each * (people - 1) + payer, total)
    assert.ok(payer >= each && each % unit === 0)
  }
  assert.deepEqual(split(bill(100000, 3)), { each: 33300, payer: 33400 })
})
test('조작: 인원과 단위를 바꾸고, 종료하는 두 번 누르기는 단위를 되돌린다', () => {
  const act = createFlow()
  let b = bill(84000, 5)
  b = act(b, 'prev', 0); assert.equal(b.people, 6)
  b = act(b, 'next', 1000); assert.equal(b.people, 5)
  b = act(b, 'tap', 5000); assert.equal(b.unit, 1000)
  assert.equal(act(b, 'exit', 5200).unit, 100)
  b = act(b, 'tap', 9000); assert.equal(b.unit, 1)
  assert.equal(act(b, 'exit', 9900).unit, 1)
  assert.equal(act(bill(1000, 2), 'next', 0).people, 2)
  assert.equal(act(EMPTY, 'tap', 0), EMPTY)
  assert.equal(withPeople(b, 500).people, 99)
})
test('안경 글과 보낼 글', () => {
  assert.equal(glassesView(bill(84000, 5)).body, '5명 · 한 사람 16,800원\n모두 같은 금액')
  assert.equal(glassesView(bill(100000, 3)).body, '3명 · 한 사람 33,300원\n계산한 사람 33,400원')
  assert.match(glassesView(bill(500, 5, 1000)).body, /너무 큽니다/)
  assert.match(glassesView(EMPTY).body, /금액이 들어옵니다/)
  assert.equal(message(bill(100000, 3)), '총 100,000원, 3명\n한 사람 33,300원씩 보내 주세요.')
})
test('저장한 것을 읽는다', () => {
  assert.equal(parseBill(''), EMPTY)
  assert.deepEqual(parseBill('{"total":84000,"people":5,"unit":10}'), bill(84000, 5, 10))
  assert.throws(() => parseBill('{}'))
})
test('카드 승인 문자에서 쓴 금액만 읽는다', () => {
  assert.deepEqual(readCard(CARD, NOW), { total: 84000, shop: '시험고기집', at: NOW, cancel: false })
  assert.deepEqual(readCard('삼성1234승인 홍*동\n누적 1,500,000원\n12,300원 일시불\n12/25 19:32 시험카페', NOW), { total: 12300, shop: '시험카페', at: NOW, cancel: false })
  assert.equal(readCard('KB국민카드1234승인취소 홍*동님 84,000원 12/25 20:00 시험고기집', NOW)?.cancel, true)
  assert.equal(readCard('체크카드 승인 5,000원 잔액 90,000원', NOW)?.total, 5000)
  for (const raw of ['승인거절 84,000원 한도초과', '해외승인 USD 12.00 (16,000원)', '[국외발신] 84,000원 승인 문의 02-1', '카드 청구 금액 승인 84,000원', '저녁 84,000원 나왔어', '승인번호를 확인하세요']) assert.equal(readCard(raw, NOW), null, raw)
})
test('새 결제는 저절로 채우고, 계산하는 중이면 덮지 않는다', () => {
  const pay = (total: number, at: number) => ({ total, shop: '', at })
  const b = autoFill(EMPTY, [pay(84000, NOW)], NOW)
  assert.equal(b.total, 84000)
  assert.equal(autoFill(b, [pay(84000, NOW)], NOW + MIN), b)
  const busy = { ...b, people: 5, touchedAt: NOW + MIN }
  const two = [pay(9000, NOW + 2 * MIN), pay(84000, NOW)]
  assert.equal(autoFill(busy, two, NOW + 2 * MIN), busy)
  assert.match(glassesView(busy, newPayment(busy, two, NOW + 2 * MIN)).body.split('\n')[2], /새 결제 9,000원/)
  assert.deepEqual([autoFill(busy, two, NOW + 40 * MIN).total, autoFill(busy, two, NOW + 40 * MIN).people], [9000, 5])
  // 옛 결제를 골랐으면 그 뒤의 것이 다시 덮지 않는다.
  const chosen = fromPayment(busy, two[1], two[0].at)
  assert.equal(autoFill(chosen, two, NOW + 40 * MIN), chosen)
  assert.equal(autoFill(EMPTY, [pay(5000, NOW)], NOW + 200 * MIN), EMPTY)
})
test('서버: 카드 문자를 받아 주고, 취소하면 빼고, 다른 사이트는 막는다', async () => {
  let now = NOW
  const file = join(mkdtempSync(join(tmpdir(), 'pay-')), 'sub', 'p.json')
  const server = createApp(createApi(file, () => now))
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok))
  const { port } = server.address() as AddressInfo
  const ask = (method: string, path: string, body?: string, headers = {}) => new Promise<[number, string]>((ok, no) => {
    request({ port, host: '127.0.0.1', path, method, headers }, async (res) => { let t = ''; for await (const c of res) t += c; ok([res.statusCode!, t]) }).on('error', no).end(body)
  })
  const totals = async () => JSON.parse((await ask('GET', '/api/payments'))[1]).payments.map((p: { total: number }) => p.total)
  assert.equal((await ask('POST', '/api/message', CARD))[1], '{"added":true}')
  await ask('POST', '/api/message', CARD)
  assert.equal((await ask('POST', '/api/message', '안녕'))[1], '{"added":false}')
  now += 5 * MIN
  await ask('POST', '/api/message', CARD.replace('84,000', '9,000'))
  assert.deepEqual(await totals(), [9000, 84000])
  await ask('POST', '/api/message', CARD.replace('승인', '승인취소'))
  assert.deepEqual(await totals(), [9000])
  assert.equal((await ask('POST', '/api/message', 'x'.repeat(20_000)))[0], 413)
  assert.equal((await ask('GET', '/api/payments', undefined, { origin: 'https://evil.example' }))[0], 403)
  assert.equal((await ask('GET', '/api/payments', undefined, { host: 'evil.example' }))[0], 403)
  now += 25 * 60 * MIN
  assert.deepEqual(await totals(), [])
  server.close()
})
