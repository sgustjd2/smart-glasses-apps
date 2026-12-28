import test from 'node:test'
import assert from 'node:assert/strict'
import { SAY_MAX_MS, TALK_IDLE_MS } from '../src/device.ts'
import { type Effect, type Event, type State, initialState, step, type Talk } from '../src/flow.ts'
import type { Card, Group } from '../src/phrases.ts'
import { BYTES_PER_SEC, createSegmenter } from '../src/talk.ts'
import { glassesView } from '../src/view.ts'
import { loudest } from '../local/speech.ts'
import { matches, toForeign } from '../local/translate.ts'
import { createApi, createApp } from '../local/server.ts'

const card: Card = { lang: 'ja', ko: '화장실이 어디예요?', text: 'お手洗いはどこですか？', pron: '오테아라이 와 도코 데스카?' }
const groups: Group[] = [{ name: '식당', phrases: [{ id: 'a', ...card }] }]

function app() {
  let state: State = initialState()
  let at = 10_000
  let effects: Effect[] = []
  const send = (event: Event, after = 2000) => {
    at += after
    const next = step(state, event, at)
    state = next.state
    effects = next.effects.filter((e) => e.type !== 'idleTimer')
    return effects.map((e) => e.type)
  }
  send({ type: 'library', groups })
  send({ type: 'talk', ready: true })
  return {
    send,
    press: () => send({ type: 'press' }),
    get state() { return state },
    get talk() { return state.screen as Talk },
    get effects() { return effects as (Effect & Record<string, any>)[] },
  }
}
/** 첫 화면에서 대화를 고른다 */
function talking() {
  const a = app()
  assert.deepEqual(a.press(), ['listen'])
  return a
}

test('서버가 준비되면 첫 화면 맨 위에 대화하기가 보이고, 바로 누른 것은 무시한다', () => {
  const a = app()
  assert.match(glassesView(a.state, 'ja').main, /대화하기/)
  assert.deepEqual(a.send({ type: 'press' }, 100), [])
  assert.equal(a.state.screen.name, 'menu')
  assert.deepEqual(a.press(), ['listen'])
})

test('이미 밀어 본 뒤에 서버가 준비되면 보던 묶음에 머문다', () => {
  const a = app()
  a.send({ type: 'talk', ready: false })
  a.send({ type: 'swipe', direction: 'prev', pages: 1 })
  a.send({ type: 'talk', ready: true })
  assert.deepEqual(a.state.screen, { name: 'menu', index: 1 })
  assert.match(glassesView(a.state, 'ja').main, /식당/)
  a.press()
  assert.deepEqual(a.state.screen, { name: 'list', group: 0, index: 0 })
  a.send({ type: 'doublePress' })
  assert.deepEqual(a.state.screen, { name: 'menu', index: 1 })
})

test('누를 때마다 말하기 → 바꾸기 → 읽기 → 다시 듣기. 답을 보는 동안 마이크는 꺼져 있다', () => {
  const a = talking()
  const { round } = a.talk
  assert.deepEqual(a.press(), ['record'])
  assert.deepEqual(a.press(), ['convert'])
  assert.deepEqual(a.press(), [], '바꾸는 중의 누르기는 무시')
  assert.deepEqual(a.send({ type: 'said', round, said: card }), [])
  assert.equal(a.talk.phase, 'answer')
  assert.equal(glassesView(a.state, 'ja').main, card.pron)
  assert.deepEqual(a.press(), ['listen'])
  assert.notEqual(a.talk.round, round)
})

test('지난 주고받기의 답과 상대 말은 버린다', () => {
  const a = talking()
  const old = a.talk.round
  a.press(); a.press()
  a.send({ type: 'said', round: old, said: card })
  a.press()
  a.send({ type: 'heard', round: old, ko: '지난 말' })
  a.send({ type: 'said', round: old, said: card })
  assert.deepEqual([a.talk.phase, a.talk.heard, a.talk.said], ['listening', '', null])
})

test('말하려고 누른 뒤 도착한 상대 말도 보여 준다', () => {
  const a = talking()
  a.press()
  a.send({ type: 'heard', round: a.talk.round, ko: '어디에 가세요?' })
  assert.match(glassesView(a.state, 'ja').main, /어디에 가세요/)
})

test('듣는 중에 옮기지 못하면 안경에 알리고, 다음 말이 오면 지운다', () => {
  const a = talking()
  a.send({ type: 'hearFailed', round: a.talk.round })
  assert.match(glassesView(a.state, 'ja').main, /옮기지 못/)
  a.send({ type: 'heard', round: a.talk.round, ko: '네' })
  assert.match(glassesView(a.state, 'ja').main, /^네/)
})

test('알아듣지 못했거나 서버가 끊기면 알려 준다', () => {
  for (const failed of ['quiet', 'server'] as const) {
    const a = talking()
    a.press(); a.press()
    a.send({ type: 'said', round: a.talk.round, said: null, failed })
    assert.match(glassesView(a.state, 'ja').main, failed === 'server' ? /옮기지 못/ : /알아듣지 못/)
  }
})

test('나가거나 앱이 가려지거나 오래 그대로면 마이크를 끈다', () => {
  for (const leave of [{ type: 'doublePress' }, { type: 'background' }] as const) {
    const a = talking()
    assert.deepEqual(a.send(leave), ['micOff'])
    assert.equal(a.state.screen.name, 'menu')
  }
  const a = talking()
  assert.deepEqual(a.send({ type: 'idle', turn: a.state.turn }, TALK_IDLE_MS), ['micOff'])
  const b = talking()
  b.press()
  assert.deepEqual(b.send({ type: 'idle', turn: b.state.turn }, SAY_MAX_MS), ['convert'])
})

test('답 화면은 시간이 지나도 비우지 않는다', () => {
  const a = talking()
  a.press(); a.press()
  const { turn } = a.state
  a.send({ type: 'said', round: a.talk.round, said: card })
  a.send({ type: 'idle', turn })
  assert.ok(!a.state.hidden)
})

/** 0.1초짜리 소리 */
function sound(level: number): Uint8Array {
  const pcm = Buffer.alloc(BYTES_PER_SEC / 10)
  for (let i = 0; i < pcm.length; i += 2) pcm.writeInt16LE(Math.round(level * 32767) * (i % 4 ? -1 : 1), i)
  return pcm
}

test('말한 뒤 잠깐 조용하면 한 마디를 끊는다. 조용하기만 하면 끊지 않는다', () => {
  const s = createSegmenter()
  for (let i = 0; i < 100; i++) assert.equal(s.push(sound(0)), null)
  for (let i = 0; i < 10; i++) assert.equal(s.push(sound(0.2)), null)
  let out: Uint8Array | null = null
  for (let i = 0; i < 12; i++) out = s.push(sound(0))
  assert.ok(out && out.length > BYTES_PER_SEC * 2 && out.length < BYTES_PER_SEC * 3)
  assert.ok(loudest(Buffer.from(out)) > 0.1)
})

test('쉬지 않고 말해도 15초에서 끊고, 짧은 잡음은 버린다', () => {
  const s = createSegmenter()
  let at = 0
  for (let i = 1; i <= 160 && !at; i++) if (s.push(sound(0.2))) at = i
  assert.equal(at, 150)
  s.reset()
  s.push(sound(0.2))
  for (let i = 0; i < 20; i++) assert.equal(s.push(sound(0)), null)
})

test('발음은 가나 읽기를 바꿔 만들고, 바꿀 수 없으면 비운다', async () => {
  const ask = (kana: string) => async () => ({ ja: 'これはいくらですか', kana })
  assert.equal((await toForeign(ask('これ は いくら です か ？'), '', 'ja')).pron, '코레 와 이쿠라 데스 카?')
  assert.equal((await toForeign(ask('これは いくら 何 です か'), '', 'ja')).pron ?? null, null)
})

test('서버는 말을 옮겨 주고, 다른 웹사이트의 요청과 너무 큰 소리는 거절한다', async (t) => {
  const api = createApi({
    speech: { start: async () => {}, transcribe: async (pcm) => (pcm.length > 2 ? '안녕' : '') },
    ask: async (_system, _user, fields) => Object.fromEntries(fields.map((f) => [f, f === 'kana' ? 'こんにちは' : f === 'ja' ? 'こんにちは' : `옮긴 ${f}`])),
    model: async () => 'test',
  })
  const server = createApp(api)
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  t.after(() => server.close())
  const url = `http://127.0.0.1:${(server.address() as { port: number }).port}`
  const post = async (path: string, size: number, headers = {}) => {
    const res = await fetch(url + path, { method: 'POST', headers, body: new Uint8Array(size) })
    return { status: res.status, body: res.status === 200 ? await res.json() : null }
  }
  assert.deepEqual((await post('/api/say?lang=ja', 100)).body, { ko: '안녕', text: 'こんにちは', pron: '콘니치와' })
  assert.deepEqual((await post('/api/say?lang=ja', 2)).body, { ko: '' })
  assert.deepEqual((await post('/api/hear?lang=en', 100)).body, { ko: '옮긴 ko' })
  assert.equal((await post('/api/say?lang=fr', 100)).status, 404)
  assert.equal((await post('/api/say?lang=ja', 100, { Origin: 'https://evil.example' })).status, 403)
  assert.equal((await post('/api/say?lang=ja', 2_000_001)).status, 413)
})

test('상대 말이 끝나자마자 눌러도 남은 말을 돌려준다', () => {
  const s = createSegmenter()
  for (let i = 0; i < 10; i++) s.push(sound(0.2))
  assert.equal(s.flush()?.length, BYTES_PER_SEC)
  assert.equal(s.flush(), null)
})

test('문장과 어긋나거나 한글로 온 읽기는 발음으로 쓰지 않는다', () => {
  assert.ok(matches('お手洗いはどこですか？', 'おてあらい は どこ です か'))
  assert.ok(matches('コーヒーをください', 'こーひー を ください'))
  assert.ok(!matches('お手洗いはどこですか？', 'えき は どこ です か'))
  assert.ok(!matches('はい', '하이'))
})
