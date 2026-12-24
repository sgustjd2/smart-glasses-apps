import test from 'node:test'
import assert from 'node:assert/strict'
import { createLink, type LinkState } from '../shared/link.ts'
import { CLOSE } from '../shared/protocol.ts'

class FakeSocket extends EventTarget {
  readyState = 1
  sent: string[] = []
  send(data: string) { this.sent.push(data) }
  close() { this.readyState = 3 }
  receive(data: unknown) { this.dispatchEvent(new MessageEvent('message', { data: data === 'pong' ? data : JSON.stringify(data) })) }
  fail(code: number) { this.dispatchEvent(Object.assign(new Event('close'), { code })) }
}

function setup() {
  let now = 1_000_000
  const sockets: FakeSocket[] = []
  const states: [LinkState, number?][] = []
  const messages: unknown[] = []
  const link = createLink({
    open: () => {
      sockets.push(new FakeSocket())
      return sockets.at(-1) as unknown as WebSocket
    },
    onMessage: (m) => messages.push(m),
    onState: (s, code) => states.push(code ? [s, code] : [s]),
    now: () => now,
    random: () => 1,
  })
  return {
    link, sockets, states, messages,
    last: () => sockets.at(-1)!,
    /** 1초씩 흘리며 실제 앱처럼 tick을 부른다 */
    pass(seconds: number) {
      for (let i = 0; i < seconds; i++) { now += 1000; link.tick() }
    },
    /** 폰이 잠겨 아무 코드도 돌지 않은 시간 */
    sleep(seconds: number) { now += seconds * 1000 },
  }
}
const ME = { type: 'me' }

test('첫 메시지를 받아야 이어진 것으로 본다', () => {
  const t = setup()
  t.link.tick()
  assert.equal(t.link.send({ a: 1 }), false)
  t.last().receive(ME)
  assert.deepEqual(t.states, [['online']])
  assert.deepEqual(t.messages, [ME])
  assert.equal(t.link.send({ a: 1 }), true)
})

test('끊기면 간격을 늘려 다시 잇고, 이어지면 간격을 되돌린다', () => {
  const t = setup()
  t.link.tick()
  t.last().receive(ME)
  t.last().fail(1006)
  assert.deepEqual(t.states, [['online'], ['lost']])
  t.pass(1)
  assert.equal(t.sockets.length, 2)
  t.last().fail(1006)
  t.pass(1)
  assert.equal(t.sockets.length, 2, '두 번째는 2초 뒤')
  t.pass(1)
  assert.equal(t.sockets.length, 3)
  t.last().receive(ME)
  t.last().fail(1006)
  t.pass(1)
  assert.equal(t.sockets.length, 4)
})

test('답이 없는 연결은 35초 뒤 끊긴 것으로 보고 다시 잇는다', () => {
  const t = setup()
  t.link.tick()
  t.last().receive(ME)
  t.pass(20)
  assert.deepEqual(t.last().sent, ['ping'])
  t.last().receive('pong')
  t.pass(34)
  assert.equal(t.sockets.length, 1)
  t.pass(1)
  assert.equal(t.sockets.length, 2)
  assert.deepEqual(t.states, [['online'], ['lost']])
})

test('폰을 5분 잠갔다 돌아오면 바로 새로 잇는다', () => {
  const t = setup()
  t.link.tick()
  t.last().receive(ME)
  t.sleep(300)
  t.link.wake()
  assert.equal(t.sockets.length, 2)
  // 버린 연결에서 뒤늦게 온 소식은 무시한다.
  t.sockets[0].receive(ME)
  t.sockets[0].fail(CLOSE.CLOSED)
  assert.deepEqual(t.states, [['online'], ['lost']])
  t.last().receive(ME)
  assert.deepEqual(t.states.at(-1), ['online'])
})

test('잠깐 다녀와도 연결을 확인하고, 4초 안에 답이 없으면 새로 잇는다', () => {
  const t = setup()
  t.link.tick()
  t.last().receive(ME)
  t.sleep(10)
  t.link.wake()
  assert.deepEqual(t.last().sent, ['ping'])
  t.pass(4)
  assert.equal(t.sockets.length, 2)
})

test('방이 없거나 닫히면 다시 잇지 않는다', () => {
  for (const code of [CLOSE.NO_ROOM, CLOSE.CLOSED]) {
    const t = setup()
    t.link.tick()
    t.last().fail(code)
    t.pass(60)
    t.link.wake()
    assert.equal(t.sockets.length, 1)
    assert.deepEqual(t.states, [['ended', code]])
  }
})

test('닫혔다는 메시지만 와도 끝낸다', () => {
  const t = setup()
  t.link.tick()
  t.last().receive(ME)
  t.last().receive({ type: 'closed' })
  t.last().fail(1006)
  t.pass(60)
  assert.equal(t.sockets.length, 1)
  assert.deepEqual(t.states, [['online'], ['ended', CLOSE.CLOSED]])
  assert.deepEqual(t.messages, [ME])
})
