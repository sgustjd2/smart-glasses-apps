import assert from 'node:assert/strict'
import { request } from 'node:http'
import type { AddressInfo } from 'node:net'
import test from 'node:test'
import { createApi } from '../local/api.ts'
import { demoRun, demoSpeech } from '../local/demo.ts'
import { Failure, readTasks } from '../local/mac.ts'
import { createApp } from '../local/server.ts'
import { dueText, sortTasks, type Task } from '../src/tasks.ts'
import { added, glassesView, initial, loaded, move, press } from '../src/view.ts'
import { ADD_ID, cleanTitle, CONFIRM_GUARD_MS, createVoice, LISTEN_MS } from '../src/voice.ts'

const now = new Date(2026, 11, 28, 12).getTime()
const task = (id: string, due: number | null = null): Task => ({ id, title: `할 일 ${id}`, list: '목록', due })

test('기한 글과 순서', () => {
  const at = (day: number, hour = 0) => new Date(2026, 11, day, hour).getTime()
  assert.deepEqual([at(27), at(28), at(28, 9), at(28, 15), at(29), at(31, 9)].map((d) => dueText(d, now)), ['지남', '오늘', '지남', '오늘 15:00', '내일', '12/31 9:00'])
  assert.deepEqual(sortTasks([task('c'), task('b', at(30)), task('d'), task('a', at(29))]).map((t) => t.id), ['a', 'b', 'c', 'd'])
})

test('두 번 눌러야 완료하고, 밀면 취소한다', () => {
  const s = loaded(initial, [task('a'), task('b')])
  const asked = press(move(s, 1))
  assert.equal(asked.complete, undefined)
  assert.match(glassesView(asked.state, now).body, /할 일 b/)
  assert.equal(press(asked.state).complete, 'b')
  assert.equal(move(asked.state, 1).confirming, false)
  assert.equal(move(asked.state, 1).id, 'b')
})

test('새 목록에서 순서가 바뀌어도 같은 것을 고르고, 없어지면 묻기를 거둔다', () => {
  const asked = press(move(loaded(initial, [task('a'), task('b')]), 1)).state
  assert.equal(press(loaded(asked, [task('b'), task('a')])).complete, 'b')
  const gone = loaded(asked, [task('a'), task('c')])
  assert.equal(gone.confirming, false)
  assert.equal(press(gone).complete, undefined)
  assert.equal(glassesView(loaded(asked, []), now).body, '남은 할 일이 없습니다\n> + 말로 적기')
})

test('이상한 답은 빈 목록이 아니라 오류', async () => {
  await assert.rejects(readTasks(async () => 'x'), { code: 'upstream' })
  await assert.rejects(readTasks(async () => '{}'), { code: 'upstream' })
})

test('서버: 다른 곳의 요청은 막고, 내보낸 것만 완료한다', async (t) => {
  const run = demoRun(now)
  const done: string[] = []
  const server = createApp(createApi((script, args) => { done.push(...args); return run(script, args) }))
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok))
  t.after(() => server.close())
  const { port } = server.address() as AddressInfo
  const call = (path: string, headers: Record<string, string> = {}, body?: string) => new Promise<{ status: number; data: any }>((ok) => {
    const req = request({ port, host: '127.0.0.1', path, method: body ? 'POST' : 'GET', headers }, (res) => {
      let text = ''
      res.on('data', (c) => { text += c }).on('end', () => ok({ status: res.statusCode!, data: JSON.parse(text || '{}') }))
    })
    req.end(body)
  })
  const json = { 'Content-Type': 'application/json' }
  assert.equal((await call('/api/tasks', { Host: 'evil.example' })).status, 403)
  assert.equal((await call('/api/complete', json, '{"id":"a"}')).status, 404)
  assert.equal((await call('/api/tasks')).data.tasks.length, 5)
  assert.equal((await call('/api/complete', { ...json, Origin: 'https://evil.example' }, '{"id":"a"}')).status, 403)
  assert.equal((await call('/api/complete', { 'Content-Type': 'text/plain' }, '{"id":"a"}')).status, 404)
  assert.deepEqual(done, [])
  assert.equal((await call('/api/complete', json, '{"id":"a"}')).status, 200)
  assert.deepEqual(done, ['a'])
  assert.equal((await call('/api/tasks')).data.tasks.length, 4)
})

test('접근을 막으면 그 이유를 알린다', async (t) => {
  const server = createApp(createApi(async () => { throw new Failure('permission') }))
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok))
  t.after(() => server.close())
  const response = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/tasks`)
  assert.deepEqual([response.status, await response.json()], [502, { error: 'permission' }])
})

test('말로 적기 줄은 목록이 새로 와도 남고, 할 일이 없어도 고를 수 있다', () => {
  const s = move(loaded(initial, [task('a'), task('b')]), -1)
  assert.equal(s.id, ADD_ID)
  assert.equal(press(loaded(s, [task('c')])).listen, true)
  assert.equal(press(loaded(initial, [])).listen, true)
  assert.match(glassesView(s, now).body, /> \+ 말로 적기/)
})

function voiceWith(text = '우유 사기') {
  let at = 1000
  const log: unknown[] = []
  const voice = createVoice({
    mic: (on) => log.push(on ? 'on' : 'off'), warm: () => {}, hear: async () => text, add: async (t) => { log.push(t); return 'x' },
    added: () => {}, unsure: () => {}, changed: () => {}, fits: (t) => t.length < 20, now: () => at,
  })
  return { voice, log, wait: (ms: number) => { at += ms } }
}
const settle = () => new Promise((ok) => setImmediate(ok))

test('듣고 확인한 뒤에만 저장하고, 급한 두 번째 누르기는 버린다', async () => {
  const { voice, log, wait } = voiceWith()
  voice.start()
  voice.audio(new Uint8Array(4))
  voice.tap()
  await settle()
  assert.equal(voice.state?.phase, 'confirm')
  voice.tap()
  assert.equal(voice.state?.phase, 'confirm')
  wait(CONFIRM_GUARD_MS)
  voice.tap()
  voice.tap()
  await settle()
  assert.equal(voice.state, null)
  assert.deepEqual(log, ['on', 'off', '우유 사기'])
})

test('취소하면 마이크를 끄고 늦은 답을 버린다. 시간이 지나면 스스로 끝낸다', async () => {
  const { voice, log, wait } = voiceWith()
  voice.start()
  voice.audio(new Uint8Array(4))
  voice.tap()
  voice.swipe()
  await settle()
  assert.equal(voice.state, null)
  voice.start()
  wait(LISTEN_MS)
  voice.tick()
  assert.equal(voice.state?.phase, 'note')
  assert.deepEqual(log, ['on', 'off', 'on', 'off'])
  assert.equal(cleanTitle(' - 우유 사기. '), '우유 사기')
})

test('서버: 소리를 글로 바꾸고, 확인한 글만 적는다', async (t) => {
  const server = createApp(createApi(demoRun(now), Date.now, demoSpeech))
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok))
  t.after(() => server.close())
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  const post = (path: string, type: string, body: BodyInit) => fetch(base + path, { method: 'POST', headers: { 'Content-Type': type }, body })
  assert.deepEqual(await (await post('/api/hear', 'application/octet-stream', new Uint8Array(3200))).json(), { text: '세금계산서 보내기' })
  assert.equal((await post('/api/hear', 'text/plain', 'x')).status, 404)
  assert.equal((await post('/api/hear', 'application/octet-stream', new Uint8Array(700_000))).status, 413)
  assert.equal((await post('/api/add', 'application/json', '{"title":" . "}')).status, 400)
  const { id } = await (await post('/api/add', 'application/json', '{"title":"화분에 물 주기"}')).json()
  const { tasks } = await (await fetch(base + '/api/tasks')).json()
  assert.ok(tasks.some((x: Task) => x.id === id && x.title === '화분에 물 주기'))
})

test('방금 적은 것은 새 목록이 오기 전에도 화면에서 고른 것과 같다', () => {
  const s = added(move(loaded(initial, [task('a')]), -1), 'n', '새 일')
  assert.match(glassesView(s, now).body, /> 새 일/)
  assert.equal(press(press(s).state).complete, 'n')
})
