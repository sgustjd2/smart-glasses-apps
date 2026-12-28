import assert from 'node:assert/strict'
import { request } from 'node:http'
import type { AddressInfo } from 'node:net'
import test from 'node:test'
import { createApi, createBoard } from '../local/api.ts'
import { readJobs } from '../local/claude.ts'
import { demoRun } from '../local/demo.ts'
import { createApp } from '../local/server.ts'
import { ago, type Job } from '../src/jobs.ts'
import { glassesView, initial, isStale, loaded, move, press } from '../src/view.ts'

const job = (id: string, state: Job['state']): Job => ({ id, name: `작업 ${id}`, folder: 'f', state, reason: state === 'waiting' ? '답 필요' : '', since: null })

test('상태를 읽고, 모르는 것은 뺀다', async () => {
  const jobs = await readJobs(async () => JSON.stringify([
    { sessionId: 'a', cwd: '/x/폴더', status: 'waiting', waitingFor: '새 이유' },
    { sessionId: 'b', status: '새 상태' },
    { cwd: '/y', status: 'busy' },
  ]))
  assert.deepEqual(jobs, [{ id: 'a', name: '폴더', folder: '폴더', state: 'waiting', reason: '확인 필요', since: null }])
  await assert.rejects(readJobs(async () => 'x'), { code: 'upstream' })
})

test('급한 것이 앞이고, 바뀐 것만 시각이 있다', async () => {
  let status = 'busy'
  const board = createBoard(async () => JSON.stringify([{ sessionId: 'a', name: 'a', status: 'idle' }, { sessionId: 'b', name: 'b', status }]), () => 1000)
  assert.deepEqual((await board()).map((j) => [j.id, j.since]), [['b', null], ['a', null]])
  status = 'waiting'
  assert.deepEqual((await board()).map((j) => [j.id, j.since]), [['b', 1000], ['a', null]])
  assert.deepEqual([null, 0, -120_000, -7_200_000].map((s) => ago(s, 0)), ['', '방금', '2분 전', '2시간 전'])
})

test('새로 답을 기다리면 맨 위로 돌아간다', () => {
  const moved = move(loaded(initial, [job('a', 'busy'), job('b', 'idle')], 0), 1)
  assert.equal(moved.id, 'b')
  assert.equal(loaded(moved, [job('a', 'busy'), job('b', 'idle')], 0).id, 'b')
  const asked = loaded(press(moved), [job('a', 'waiting'), job('b', 'idle')], 0)
  assert.deepEqual([asked.id, asked.detail], [null, false])
  assert.match(glassesView(asked, 0).status, /답 필요 1/)
  assert.match(glassesView(press(asked), 0).body, /작업 a\nf\n답 필요/)
  assert.equal(glassesView(loaded(asked, [], 0), 0).body, '켜 둔 작업이 없습니다')
})

test('방금 멈춘 작업은 화면에 보인다', () => {
  const busy = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => job(id, 'busy'))
  const after = loaded(loaded(initial, busy, 0), [...busy.slice(0, 5), job('f', 'idle')], 0)
  assert.match(glassesView(after, 0).body, /> 멈춤 · 작업 f/)
})

test('오래 받지 못하면 예전 상태라고 알린다', () => {
  const b = loaded(initial, [job('a', 'busy')], 1000)
  assert.equal(isStale(b, 31_000), false)
  assert.deepEqual([glassesView(b, 31_001).hint.replace(/^\d\d:\d\d · /, ''), glassesView(b, 31_001).hintBright], ['예전 상태 · 누르면 새로', true])
})

test('서버는 다른 곳의 요청을 막고 목록만 준다', async (t) => {
  const server = createApp(createApi(createBoard(demoRun)))
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok))
  t.after(() => server.close())
  const { port } = server.address() as AddressInfo
  const call = (path: string, headers: Record<string, string> = {}) => new Promise<{ status: number; data: any }>((ok) => {
    request({ port, host: '127.0.0.1', path, headers }, (res) => {
      let text = ''
      res.on('data', (c) => { text += c }).on('end', () => ok({ status: res.statusCode!, data: JSON.parse(text || '{}') }))
    }).end()
  })
  assert.equal((await call('/api/jobs', { Host: 'evil.example' })).status, 403)
  assert.equal((await call('/api/jobs', { Origin: 'https://evil.example' })).status, 403)
  assert.equal((await call('/api/other')).status, 404)
  const { data } = await call('/api/jobs')
  assert.deepEqual(data.jobs.map((j: Job) => j.state), ['waiting', 'waiting', 'busy', 'idle', 'idle'])
})
