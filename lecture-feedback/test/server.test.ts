// 실제 서버 코드를 로컬 Cloudflare 런타임에서 돌려 시험한다. 인터넷과 계정을 쓰지 않는다.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { CLOSE, makeToken } from '../shared/protocol.ts'
import { host, openRoom, startServer, student } from './wrangler.ts'

const PORT = 5230
const dir = mkdtempSync(join(tmpdir(), 'lecture-feedback-'))
let server: Awaited<ReturnType<typeof startServer>>
before(async () => { server = await startServer(PORT, dir) })
after(async () => {
  await server.stop()
  rmSync(dir, { recursive: true, force: true })
})

test('수강생 100명: 한꺼번에 접속해 반응과 질문을 보내면 강사에게 모두 모인다', async () => {
  const room = await openRoom(server.url)
  const h = await host(server.url, room).until((c) => c.get('questions'), '강사 접속')
  const people = Array.from({ length: 100 }, () => student(server.url, room.code, makeToken()))
  await Promise.all(people.map((p) => p.until(() => p.get('me'), '수강생 접속')))
  people.forEach((p, i) => p.send({ type: 'react', value: i < 70 ? 'ok' : 'hard', round: 1 }))
  people.slice(0, 20).forEach((p, i) => p.send({ type: 'ask', key: `k${i}`, text: `질문 ${i}` }))
  await h.until((c) => c.get('counts')?.ok === 70 && c.get('counts')?.hard === 30, '반응 100개')
  await h.until((c) => c.get('questions')?.questions.length === 20, '질문 20개')

  // 강사가 새로 받으면 모두에게 알려진다.
  h.send({ type: 'newRound', round: 1 })
  await Promise.all(people.map((p) => p.until(() => p.get('me')?.round === 2 && p.get('me')?.reaction === null)))
  assert.deepEqual(h.get('counts'), { type: 'counts', ok: 0, hard: 0, round: 2 })

  // 닫으면 모두 끊기고, 저장한 질문이 없어진다.
  h.send({ type: 'close' })
  await Promise.all([...people, h].map((p) => p.until(() => p.closeCode === CLOSE.CLOSED, '닫힘')))
  await student(server.url, room.code, makeToken()).until((c) => c.closeCode === CLOSE.NO_ROOM, '닫힌 방')
  await host(server.url, room).until((c) => c.closeCode === CLOSE.NO_ROOM, '닫힌 방의 강사')
})

test('수강생은 다른 사람의 질문이나 반응 수를 받지 못하고, 관리 명령도 쓸 수 없다', async () => {
  const room = await openRoom(server.url)
  const h = await host(server.url, room).until((c) => c.get('counts'))
  const [a, b] = [student(server.url, room.code, makeToken()), student(server.url, room.code, makeToken())]
  await a.until((c) => c.get('me'))
  await b.until((c) => c.get('me'))
  a.send({ type: 'ask', key: 'k', text: '<img src=x onerror=alert(1)>' })
  await a.until((c) => c.get('asked'))
  await h.until((c) => c.get('questions')?.questions[0]?.text === '<img src=x onerror=alert(1)>', '글자 그대로')
  for (const command of [
    { type: 'close' }, { type: 'delete', id: 1 }, { type: 'hide', id: 1, value: true }, { type: 'done', id: 1, value: true },
    { type: 'newRound', round: 1 }, { type: 'react', value: 'admin', round: 1 }, { type: 'ask', key: 1, text: {} },
    null, [], 'x', '{', 'x'.repeat(5000),
  ]) b.send(command as object)
  b.send({ type: 'react', value: 'ok', round: 1 })
  await h.until((c) => c.get('counts')?.ok === 1)
  assert.deepEqual(h.get('questions')?.questions.map((q) => [q.id, q.done, q.hidden]), [[1, false, false]])
  assert.deepEqual([...new Set([...a.all, ...b.all].map((m) => m.type))].sort(), ['asked', 'me'])
})

test('수강생 값으로 강사 자리에 들어갈 수 없고, 없는 방과 똑같이 거절한다', async () => {
  const room = await openRoom(server.url)
  const token = makeToken()
  await student(server.url, room.code, token).until((c) => c.get('me'))
  const missing = { ...room, code: 'ZZZZZZ' }
  for (const c of [host(server.url, { ...room, hostKey: token }), host(server.url, { ...room, hostKey: '' }), host(server.url, missing)]) {
    await c.until(() => c.closeCode === CLOSE.NO_ROOM, '거절')
    assert.equal(c.all.length, 0)
  }
  for (const code of ['ZZZZZZ', 'x', '000000']) {
    await student(server.url, code, makeToken()).until((c) => c.closeCode === CLOSE.NO_ROOM, code)
  }
})

test('다시 접속하면 자기 반응이 돌아오고, 다시 보낸 질문은 겹치지 않는다', async () => {
  const room = await openRoom(server.url)
  const token = makeToken()
  const first = await student(server.url, room.code, token).until((c) => c.get('me'))
  first.send({ type: 'react', value: 'hard', round: 1 })
  first.send({ type: 'ask', key: 'same', text: '질문' })
  await first.until((c) => c.get('asked'))
  first.ws.close()
  const second = await student(server.url, room.code, token).until((c) => c.get('me')?.reaction === 'hard', '반응 복원')
  second.send({ type: 'ask', key: 'same', text: '질문' })
  await second.until((c) => c.get('asked'))
  second.send({ type: 'ask', key: 'other', text: '바로 또' })
  await second.until((c) => c.get('askFailed')?.error === 'wait')
  const h = await host(server.url, room).until((c) => c.get('questions'))
  assert.equal(h.get('questions')?.questions.length, 1)
  assert.equal(h.get('counts')?.hard, 1)
})

test('메시지를 쏟아내는 연결은 끊는다', async () => {
  const room = await openRoom(server.url, '10.0.0.2')
  const s = await student(server.url, room.code, makeToken()).until((c) => c.get('me'))
  for (let i = 0; i < 100; i++) s.send({ type: 'react', value: i % 2 ? 'ok' : 'hard', round: 1 })
  await s.until((c) => c.closeCode === CLOSE.BUSY, '끊김')
})

test('방 열기를 되풀이하면 막는다', async () => {
  const results = []
  for (let i = 0; i < 8; i++) results.push(await openRoom(server.url, '10.0.0.3').then(() => 200, (e) => e.message))
  assert.equal(results.filter((r) => r === 200).length, 5)
  assert.match(String(results.at(-1)), /429/)
})

test('코드를 마구 넣어 보면 막는다. 그래도 같은 와이파이의 강사는 다시 들어온다', async () => {
  const room = await openRoom(server.url)
  let busy = 0
  for (let i = 0; i < 310 && !busy; i += 31) {
    const tries = Array.from({ length: 31 }, () => student(server.url, 'GGGGGG', makeToken()))
    await Promise.all(tries.map((t) => t.until(() => t.closeCode)))
    busy += tries.filter((t) => t.closeCode === CLOSE.BUSY).length
  }
  assert.ok(busy > 0)
  await student(server.url, room.code, makeToken()).until((c) => c.closeCode === CLOSE.BUSY, '수강생은 막힘')
  await host(server.url, room).until((c) => c.get('questions'), '강사는 들어옴')
})
