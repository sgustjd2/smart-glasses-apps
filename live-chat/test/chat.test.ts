import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { test } from 'node:test'
import { createApp } from '../local/server.ts'
import { createYoutube, readMessage } from '../local/youtube.ts'
import { EMPTY, type Log, merge, type Message, move, readWho, reveal, unread, visible } from '../src/chat.ts'
import { MESSAGE_BOXES, MESSAGE_LINES } from '../src/device.ts'
import { glassesView } from '../src/view.ts'

const msgs = (from: number, count: number, text = '안녕'): Message[] => Array.from({ length: count }, (_, i) => ({ seq: from + i, name: '가', text: `${text}${from + i}` }))

test('채널 이름과 방송 주소를 읽는다', () => {
  for (const [raw, who] of [
    ['@my.name', '@my.name'], [' myname ', '@myname'], ['https://www.youtube.com/@%EA%B0%80%EB%82%98%EB%8B%A4/live', '@가나다'],
    ['https://www.youtube.com/watch?v=abcdefghijk&t=1s', 'v:abcdefghijk'], ['https://youtu.be/abcdefghijk?si=x', 'v:abcdefghijk'],
    ['https://www.youtube.com/live/abcdefghijk', 'v:abcdefghijk'], ['https://studio.youtube.com/video/abcdefghijk/livestreaming', 'v:abcdefghijk'], ['v:abcdefghijk', 'v:abcdefghijk'],
    ['https://youtube.com/channel/UC1234567890123456789012', 'UC1234567890123456789012'], ['', ''], ['가 나', ''], ['https://example.com/@abc', ''],
  ]) assert.equal(readWho(raw), who, raw)
})
test('유튜브 글을 읽는다', () => {
  const read = (snippet: object, displayName = '@가') => readMessage({ snippet, authorDetails: { displayName } })
  assert.deepEqual(read({ displayMessage: '안녕 :hand-pink-waving: 👋' }), { name: '가', text: '안녕' })
  assert.equal(read({ displayMessage: '👏👏:face-blue:' }), null)
  assert.equal(read({ type: 'messageDeletedEvent' }), null)
  assert.deepEqual(read({ displayMessage: '₩5,000 from 가', superChatDetails: { amountDisplayString: '₩5,000', userComment: '고마워요' } }), { name: '가', text: '고마워요', paid: '₩5,000' })
  assert.deepEqual(read({ superStickerDetails: { amountDisplayString: '₩2,000' } }), { name: '가', text: '', paid: '₩2,000' })
})
test('처음 글은 한꺼번에, 몰려온 글은 나눠 보여 준다', () => {
  let log = merge(EMPTY, { id: 'a', messages: msgs(1, 10) })
  assert.equal(visible(log).length, 10)
  log = merge(log, { id: 'a', messages: msgs(11, 10) })
  assert.equal(visible(log).length, 10)
  log = reveal(log)
  assert.equal(visible(log).length, 12)
  for (let i = 0; i < 10; i++) log = reveal(log)
  assert.equal(visible(log).length, 20)
  assert.equal(merge(log, { id: 'b', messages: [] }).all.length, 0)
  // 방송을 켠 직후라 처음에 글이 없던 때
  assert.equal(visible(merge(merge(EMPTY, { id: 'a', messages: [] }), { id: 'a', messages: msgs(1, 3) })).length, 3)
})
test('밀면 지난 글로 가고, 멈춘 동안 온 글을 센다', () => {
  let log: Log = merge(EMPTY, { id: 'a', messages: msgs(1, 20) })
  log = move(log, 'prev', 6)
  assert.equal(visible(log).at(-1)!.seq, 14)
  log = merge(log, { id: 'a', messages: msgs(21, 5) })
  assert.equal(visible(reveal(log)).at(-1)!.seq, 14)
  assert.equal(unread(log), 11)
  log = move(log, 'next', 6)
  assert.equal(visible(log).at(-1)!.seq, 20)
  log = move(log, 'next', 6)
  assert.deepEqual([log.end, log.shown], [null, 25])
  assert.equal(move(log, 'next', 6), log)
  const held = move(log, 'tap', 6)
  assert.equal(held.end, 25)
  assert.equal(move(held, 'tap', 6).end, null)
  assert.equal(move(merge(EMPTY, { id: 'a', messages: msgs(1, 3) }), 'prev', 3).end, null)
  assert.equal(move(EMPTY, 'tap', 0), EMPTY)
})
test('안경 글은 상자 세 개에 하나씩 넣고, 긴 글은 두 줄에서 줄인다', () => {
  const log = merge(EMPTY, { id: 'a', messages: [...msgs(1, 9), { seq: 10, name: '나', text: '긴 글 '.repeat(60) }, { seq: 11, name: '다', text: '고마워요', paid: '₩5,000' }] })
  const v = glassesView('@a', log, 'live', '방송')
  assert.equal(v.boxes.length, MESSAGE_BOXES)
  assert.ok(v.boxes.every((box) => box.split('\n').length <= MESSAGE_LINES))
  assert.equal(v.boxes.at(-1), '★ 다 ₩5,000: 고마워요')
  assert.match(v.boxes.at(-2)!, /…$/)
  assert.equal(v.count, 3)
  assert.match(glassesView('@a', move(log, 'prev', v.count), 'live', '방송').hint, /멈춤 · 새 글 3개/)
  // 글이 적으면 아래부터 채운다
  assert.deepEqual(glassesView('@a', merge(EMPTY, { id: 'a', messages: msgs(1, 1) }), 'live', '방송').boxes, [' ', ' ', '가: 안녕1'])
  assert.match(glassesView('', EMPTY, null, '').boxes[0], /채널을/)
  assert.match(glassesView('@a', EMPTY, 'waiting', '').boxes[0], /기다리는/)
  assert.equal(glassesView('@a', log, 'offline', '방송').hintBright, true)
})
/** 가짜 유튜브 */
function fake() {
  const calls: string[] = []
  const now = { ms: 1_000_000, live: true, error: null as null | [number, string], items: 2 }
  let n = 0
  const youtube = createYoutube('test-key', async (url, init) => {
    assert.ok(!url.includes('test-key'))
    assert.equal(new Headers(init?.headers as Record<string, string>).get('x-goog-api-key'), 'test-key')
    const path = new URL(url).pathname.split('/v3/')[1]
    calls.push(path)
    if (now.error) return Response.json({ error: { errors: [{ reason: now.error[1] }] } }, { status: now.error[0] })
    if (path === 'channels') return Response.json({ items: [{ id: 'UCx' }] })
    if (path === 'search') return Response.json({ items: now.live ? [{ id: { videoId: 'v' } }] : [] })
    if (path === 'videos') return Response.json({ items: [{ snippet: { title: '방송' }, liveStreamingDetails: { activeLiveChatId: 'c' } }] })
    return Response.json({ nextPageToken: 't', pollingIntervalMillis: 1000, items: Array.from({ length: now.items }, () => ({ snippet: { displayMessage: `글${++n}` }, authorDetails: { displayName: '가' } })) })
  }, () => now.ms)
  return { youtube, calls, now }
}
test('방송을 찾아 새 글만 주고, 6초보다 자주 묻지 않는다', async () => {
  const { youtube, calls, now } = fake()
  const first = await youtube('@a', '', 0, false)
  assert.deepEqual([first.state, first.title, first.messages.map((m) => m.text)], ['live', '방송', ['글1', '글2']])
  assert.deepEqual(calls, ['channels', 'search', 'videos', 'liveChat/messages'])
  now.ms += 5000
  assert.deepEqual((await youtube('@a', first.id, 2, false)).messages, [])
  assert.equal(calls.length, 4)
  now.ms += 1000
  assert.deepEqual((await youtube('@a', first.id, 2, false)).messages.map((m) => m.text), ['글3', '글4'])
  // 서버가 다시 켜져 방송 번호가 다르면 처음부터 준다
  assert.equal((await youtube('@a', '다른', 99, false)).messages.length, 4)
})
test('방송이 없으면 5분에 한 번만 찾고, 끝나면 다시 기다린다', async () => {
  const { youtube, calls, now } = fake()
  now.live = false
  assert.equal((await youtube('@a', '', 0, false)).state, 'waiting')
  const before = calls.length
  now.ms += 30_000
  await youtube('@a', '', 0, true)
  assert.equal(calls.length, before)
  now.ms += 30_000
  await youtube('@a', '', 0, true)
  assert.deepEqual(calls.slice(before), ['search'])
  now.live = true
  now.ms += 300_000
  assert.equal((await youtube('@a', '', 0, false)).state, 'live')
  now.error = [403, 'liveChatEnded']
  now.ms += 6000
  assert.equal((await youtube('@a', '', 0, false)).state, 'waiting')
})
test('키와 한도 문제를 나눠 알리고 한도가 차면 쉰다', async () => {
  for (const [status, reason, state] of [[400, 'badRequest', 'upstream'], [400, 'keyInvalid', 'key'], [403, 'quotaExceeded', 'quota'], [500, '', 'upstream']] as const) {
    const { youtube, now, calls } = fake()
    now.error = [status, reason]
    assert.equal((await youtube('@a', '', 0, false)).state, state, reason)
    now.ms += 59_000
    await youtube('@a', '', 0, false)
    assert.equal(calls.length, 1)
  }
})
test('서버는 다른 사이트의 요청과 앱 밖의 파일을 막는다', async () => {
  const server = createApp(fake().youtube)
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  const at = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  assert.equal((await (await fetch(`${at}/api/chat?who=@abc`)).json()).state, 'live')
  assert.equal((await fetch(`${at}/api/chat?who=%20`)).status, 400)
  assert.equal((await fetch(`${at}/api/chat?who=@abc`, { method: 'POST' })).status, 403)
  for (const path of ['/..%2fpackage.json', '/%2e%2e/package.json', '/%E0%A4%A', '/없음']) assert.equal((await fetch(at + path)).status, 404, path)
  server.close()
})
test('오래 멈춰 두어도 글이 보이고 최신으로 돌아갈 수 있다', () => {
  let log = move(merge(EMPTY, { id: 'a', messages: msgs(1, 20) }), 'tap', 6)
  for (let i = 0; i < 6; i++) log = merge(log, { id: 'a', messages: msgs(21 + i * 100, 100) })
  assert.ok(glassesView('@a', log, 'live', '방송').count > 0)
  log = move(log, 'tap', 1)
  assert.deepEqual([log.end, visible(log).at(-1)!.seq], [null, 620])
})
test('오래된 자리표가 거절되면 방송을 다시 찾는다', async () => {
  const { youtube, calls, now } = fake()
  await youtube('@a', '', 0, false)
  now.error = [400, 'pageTokenInvalid']
  now.ms += 6000
  await youtube('@a', '', 0, false)
  now.error = null
  now.ms += 15_000
  const before = calls.length
  assert.equal((await youtube('@a', '', 0, false)).state, 'live')
  assert.deepEqual(calls.slice(before), ['search', 'videos', 'liveChat/messages'])
})
