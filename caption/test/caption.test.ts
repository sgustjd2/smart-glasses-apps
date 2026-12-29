import assert from 'node:assert/strict'
import { request } from 'node:http'
import type { AddressInfo } from 'node:net'
import { test } from 'node:test'
import { createApp, demoSpeech } from '../local/server.ts'
import { createListener, glassesView, HIDE_MS, KEEP, LISTEN_MS, linesOf, pagesOf, PAGE_LINES } from '../src/caption.ts'

const tick = () => new Promise((done) => setImmediate(done))
function setup(hear = async () => '질문입니다') {
  const mic: boolean[] = []
  let now = 1000
  const listener = createListener({ mic: (on) => mic.push(on), warm: () => {}, hear, changed: () => {}, now: () => now })
  return { listener, mic, later: (ms: number) => { now += ms }, now: () => now }
}
const sound = new Uint8Array(3200)

test('누르면 듣고 다시 누르면 글이 되며, 새 글이 앞에 온다', async () => {
  const { listener, mic } = setup()
  for (let i = 0; i < KEEP + 2; i++) { listener.tap(); listener.audio(sound); listener.tap(); await tick() }
  assert.equal(listener.captions.length, KEEP)
  assert.deepEqual(mic.slice(0, 2), [true, false])
  assert.equal(listener.phase.name, 'idle')
})

test('30초가 지나면 스스로 끝내고, 소리가 없거나 취소하면 글이 생기지 않는다', async () => {
  const { listener, mic, later } = setup()
  listener.tap()
  listener.tap()
  assert.deepEqual(listener.phase, { name: 'note', text: '소리가 들어오지 않았습니다' })
  listener.tap(); listener.audio(sound); later(LISTEN_MS); listener.tick(); await tick()
  assert.equal(listener.captions.length, 1)
  listener.tap(); listener.audio(sound); listener.swipe(1)
  assert.equal(mic.at(-1), false)
  listener.tap(); listener.audio(sound); listener.tap(); listener.swipe(1); await tick()
  assert.equal(listener.captions.length, 1)
})

test('긴 말은 쪽으로 나누고, 오래 두면 치운다', () => {
  const long = '회사 문서에 개인 정보가 들어 있으면 어떻게 해야 하나요 '.repeat(20)
  assert.equal(linesOf(long).join(' '), long.trim())
  assert.ok(linesOf('가'.repeat(100)).length > 1)
  const pages = pagesOf([{ at: 0, text: long }])
  assert.ok(pages.length > 1 && pages.every((p) => p.lines.length <= PAGE_LINES))
  const view = glassesView({ name: 'idle' }, [{ at: 0, text: long }], 1, 10, 0)
  assert.match(view.status, /2\/\d+쪽$/)
  assert.ok(view.layout!.boxes.every((b) => b.y + b.h <= 288))
  assert.equal(glassesView({ name: 'idle' }, [{ at: 0, text: long }], 0, HIDE_MS, 0).layout!.boxes.length, 1)
})

test('다른 사이트의 요청은 받지 않는다', async (t) => {
  const app = createApp(demoSpeech)
  await new Promise<void>((done) => app.listen(0, '127.0.0.1', done))
  t.after(() => app.close())
  const { port } = app.address() as AddressInfo
  const post = (headers: Record<string, string>) => new Promise<number>((done, fail) => {
    request({ port, host: '127.0.0.1', method: 'POST', path: '/api/hear', headers: { 'content-type': 'application/octet-stream', ...headers } }, (res) => { res.resume(); done(res.statusCode!) }).on('error', fail).end(Buffer.from(sound))
  })
  assert.equal(await post({}), 200)
  assert.equal(await post({ origin: 'https://example.com' }), 403)
  assert.equal(await post({ host: 'example.com' }), 403)
})

test('치운 글은 첫 밀기에 그대로 다시 보이고, 타이머가 늦어도 들어온 소리로 끝낸다', async () => {
  const { listener, later, now } = setup()
  for (let i = 0; i < 2; i++) { listener.tap(); listener.audio(sound); listener.tap(); await tick() }
  listener.swipe(1, true)
  assert.equal(listener.at, 0)
  listener.swipe(1)
  assert.equal(listener.at, 1)
  listener.tap(); later(LISTEN_MS); listener.audio(sound); await tick()
  assert.equal(listener.phase.name, 'idle')
  assert.equal(listener.captions[0].at, now())
})
