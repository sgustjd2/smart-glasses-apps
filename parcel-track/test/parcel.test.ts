import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { request } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, test } from 'node:test'
import { createApi } from '../local/api.ts'
import { readMessage, TRIGGERS } from '../local/message.ts'
import { createApp } from '../local/server.ts'
import { createStore } from '../local/store.ts'
import { BAD_KEY, track } from '../local/tracker.ts'
import { inOrder, type Parcel, type Status } from '../src/parcels.ts'
import { glassesView } from '../src/view.ts'

const realFetch = globalThis.fetch
afterEach(() => { globalThis.fetch = realFetch })
const NOW = new Date(2026, 11, 25, 14, 30).getTime()
const HOUR = 3600_000
const START = '[CJ대한통운]배송출발\n안녕하세요 고객님\n오늘 14~16시 배송 예정입니다.\n■ 상품명 : 겨울 운동화\n■ 운송장번호 : 1234-5678-9012\n문의 010-1234-5678 https://cj.example/abc'
const read = (text: string, at = NOW) => readMessage(text, at)
const file = () => join(mkdtempSync(join(tmpdir(), 'parcel-')), 'sub', 'p.json')

test('택배 문자를 읽는다', () => {
  const p = read(START)!
  assert.deepEqual([p.id, p.name, p.number, p.status.code], ['kr.cjlogistics:123456789012', '겨울 운동화', '123456789012', 'OUT_FOR_DELIVERY'])
  for (const [text, carrier, code] of [
    ['[한진택배] 고객님의 상품이 배송완료 되었습니다. 운송장번호 512345678901', 'kr.hanjin', 'DELIVERED'],
    ['[우체국택배] 오늘 배달 예정입니다. 등기번호: 6012345678901', 'kr.epost', 'OUT_FOR_DELIVERY'],
    ['롯데택배입니다. 부재중이셔서 내일 다시 방문하겠습니다 송장번호 301234567890', 'kr.lotte', 'ATTEMPT_FAIL'],
    ['[로젠택배] 상품이 접수되었습니다', 'kr.logen', 'INFORMATION_RECEIVED'],
    ['[쿠팡] 문 앞에 놓았습니다', 'kr.coupangls', 'DELIVERED'],
    ['CJ대한통운 배송완료 예정 시간은 15시입니다', 'kr.cjlogistics', 'OUT_FOR_DELIVERY'],
  ] as const) assert.deepEqual([read(text)?.carrier, read(text)?.status.code], [carrier, code], text)
})
test('택배사 문자는 단축어가 고르는 말에 걸리고, 나중에 올 것은 오늘로 보지 않는다', () => {
  for (const text of [START, '[CJ대한통운] 오늘 14~16시 배송 예정입니다.', '[우체국택배] 등기번호 1', '[한진택배] 배달']) assert.ok(TRIGGERS.some((w) => text.includes(w)), text)
  for (const text of ['[CJ대한통운] 내일 배송 예정입니다', '[한진택배] 12월 27일 배송예정입니다', '[한진택배] 12월 27일 14~16시 배송예정', '[CJ대한통운] 배송중 12/27 도착예정']) assert.equal(read(text)?.status.code, 'IN_TRANSIT', text)
  for (const text of ['[한진택배] 12월 25일 14~16시 배송예정', '[CJ대한통운] 12/24 접수, 오늘 배송출발']) assert.equal(read(text)?.status.code, 'OUT_FOR_DELIVERY', text)
})
test('사기 문자와 택배가 아닌 문자는 넣지 않는다', () => {
  for (const text of ['[CJ대한통운] 주소지 불일치로 배송 불가 bit.ly/x', '우체국택배 관세 미납 배송 보류 http://a.b/c', '한진 도로명 주소 확인 바랍니다 배송중', '저녁에 뭐 먹을래?', '쿠팡 할인 쿠폰이 도착했어요', '']) assert.equal(read(text), null, text)
})
test('같은 택배의 문자는 하나로 합치고 옛 소식이 새 상태를 덮지 않는다', () => {
  const path = file()
  const store = createStore(path)
  store.merge(read(START)!)
  store.merge(read('[CJ대한통운] 배송완료 되었습니다. 운송장번호 123456789012', NOW + HOUR)!)
  store.merge(read(START, NOW - HOUR)!)
  const [p, ...rest] = createStore(path).list(NOW + HOUR)
  assert.deepEqual([p.name, p.status.code, rest.length], ['겨울 운동화', 'DELIVERED', 0])
  assert.equal(store.list(NOW + 72 * HOUR).length, 0)
  store.remove(p.id)
  assert.equal(store.list(NOW).length, 0)
})
test('곧 받을 것이 앞에 나오고 안경 글을 만든다', () => {
  const list = inOrder([read('[쿠팡] 배송 완료')!, read('[로젠택배] 발송했습니다')!, read(START)!])
  assert.deepEqual(list.map((p) => p.carrier), ['kr.cjlogistics', 'kr.logen', 'kr.coupangls'])
  const board = { at: NOW, parcels: list }
  const { layout, ...words } = glassesView(board, list, null, '', NOW)
  assert.ok(layout?.pics)
  assert.deepEqual(words, { status: '1/3 · 14:30 소식', body: '겨울 운동화 · CJ대한통운\n오늘 배달 중', hint: ' ', hintBright: false, focus: 1 })
  assert.match(glassesView(board, list, null, '', NOW + 24 * HOUR).body, /\n배달 중$/)
  assert.match(glassesView(board, list, null, '', NOW + 24 * HOUR).status, /12\/25 14:30 소식/)
  assert.equal(glassesView(board, list, null, '', NOW + HOUR).hintBright, true)
  assert.deepEqual(glassesView(board, list, null, '연결 안 됨', NOW).hint, '1/3 · 14:30 · 연결 안 됨')
  assert.equal(glassesView({ at: NOW, parcels: [] }, [], null, '', NOW).body, '오는 택배가 없습니다')
  assert.equal(glassesView(null, [], null, '연결 안 됨', NOW).body, '연결 안 됨')
})
test('서버: 문자를 받아 목록으로 주고, 다른 사이트의 접속과 앱 밖의 파일은 막는다', async () => {
  const calls: string[] = []
  const done: Status = { code: 'IN_TRANSIT', time: NOW, text: '간선상차', place: '대전', at: NOW }
  const server = createApp(createApi({ store: createStore(file()), track: async (c, n) => { calls.push(`${c}/${n}`); return done }, now: () => NOW }))
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok))
  const { port } = server.address() as AddressInfo
  const ask = (path: string, init: { method?: string; body?: string; headers?: Record<string, string> } = {}) => new Promise<{ status: number; json: { parcels: Parcel[]; added: boolean } }>((ok, no) => {
    const req = request({ port, host: '127.0.0.1', path, method: init.method, headers: init.headers }, async (res) => { let t = ''; for await (const c of res) t += c; ok({ status: res.statusCode!, json: t.startsWith('{') ? JSON.parse(t) : null }) })
    req.on('error', no).end(init.body)
  })
  assert.equal((await ask('/api/message', { method: 'POST', body: START })).json.added, true)
  assert.equal((await ask('/api/message', { method: 'POST', body: '안녕' })).json.added, false)
  assert.equal((await ask('/api/message', { method: 'POST', body: 'x'.repeat(20_000) })).status, 413)
  assert.equal((await ask('/api/parcels')).json.parcels.length, 1)
  await new Promise((ok) => setTimeout(ok, 20))
  const after = (await ask('/api/parcels', { headers: { host: 'mac.tail1.ts.net:8446', origin: 'https://mac.tail1.ts.net:8446' } })).json.parcels
  assert.deepEqual([after[0].status.place, calls], ['대전', ['kr.cjlogistics/123456789012']])
  assert.equal((await ask('/api/parcels', { headers: { origin: 'https://evil.example' } })).status, 403)
  assert.equal((await ask('/api/parcels', { headers: { host: 'evil.example' } })).status, 403)
  assert.equal((await ask('/..%2fpackage.json')).status, 404)
  assert.equal((await ask(`/api/parcels?id=${encodeURIComponent(after[0].id)}`, { method: 'DELETE' })).status, 200)
  assert.equal((await ask('/api/parcels')).json.parcels.length, 0)
  server.close()
})
test('조회 서비스의 답을 읽고 오류를 우리말로 알린다', async () => {
  let sent: RequestInit | undefined
  const reply = (body: unknown, code = 200) => { globalThis.fetch = async (_, init) => { sent = init; return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status: code }) } }
  const ask = () => track('id:secret', 'kr.epost', '123')
  reply({ data: { track: { lastEvent: { time: '2026-12-25T09:05:00.000+09:00', description: null, status: { code: 'IN_TRANSIT', name: '이동중' }, location: { name: '대전' } } } } })
  const ok = await ask() as Status
  assert.deepEqual([ok.code, ok.text, ok.place, ok.time], ['IN_TRANSIT', '이동중', '대전', Date.parse('2026-12-25T00:05:00Z')])
  assert.equal((sent!.headers as Record<string, string>).Authorization, 'TRACKQL-API-KEY id:secret')
  assert.doesNotMatch(sent!.body as string, /sender|recipient/)
  reply({ errors: [{ extensions: { code: 'UNAUTHENTICATED' } }] }); assert.equal(await ask(), BAD_KEY)
  reply({ data: { track: { lastEvent: null } } }); assert.equal(await ask(), '아직 조회되지 않습니다')
  reply('<html>'); assert.equal(await ask(), '조회 서비스에 연결되지 않습니다')
})
