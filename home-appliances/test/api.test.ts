import test from 'node:test'
import assert from 'node:assert/strict'
import { createApi, normalizeUrl } from '../src/api.ts'
import { inputOf } from '../src/input.ts'

const api = (reply: () => Response | Promise<Response>, seen: RequestInit[] = []) =>
  createApi({ url: 'http://localhost:1', key: 'k' }, async (_url, init) => { seen.push(init!); return reply() })

test('목록: 서버 없음, 비밀값 틀림, 이상한 응답을 구분한다', async () => {
  assert.deepEqual(await api(() => { throw new TypeError('x') }).list(), { ok: false, problem: 'unreachable' })
  assert.deepEqual(await api(() => new Response('', { status: 401 })).list(), { ok: false, problem: 'app-key' })
  assert.deepEqual(await api(() => new Response('<html>')).list(), { ok: false, problem: 'unreachable' })
  assert.deepEqual(await api(() => Response.json({ appliances: [], problem: null })).list(),
    { ok: true, value: { appliances: [], problem: null } })
})

test('제어: 응답을 못 받으면 모름, 401은 실패, 한 번만 보낸다', async () => {
  const seen: RequestInit[] = []
  assert.equal((await api(() => { throw new TypeError('x') }, seen).control('a', 'off')).result, 'unknown')
  assert.equal(seen.length, 1)
  assert.equal(seen[0].body, '{"action":"off"}')
  assert.equal((await api(() => new Response('', { status: 500 })).control('a', 'off')).result, 'unknown')
  assert.equal((await api(() => new Response('{}')).control('a', 'off')).result, 'unknown')
  assert.equal((await api(() => new Response('', { status: 401 })).control('a', 'off')).result, 'failed')
})

test('서버 주소 정리', () => {
  assert.equal(normalizeUrl(' https://a.example.com/ '), 'https://a.example.com')
  assert.equal(normalizeUrl('http://localhost:8791/appliances'), 'http://localhost:8791')
  for (const bad of ['', 'abc', 'ftp://a', 'javascript:1', 'https://u:p@a.com']) assert.equal(normalizeUrl(bad), null, bad)
})

test('안경 터치와 반지는 같은 입력이다', () => {
  for (const eventSource of [undefined, 1, 2, 3]) {
    assert.equal(inputOf({ sysEvent: { eventSource } } as any), 'press')
    assert.equal(inputOf({ sysEvent: { eventType: 3, eventSource } } as any), 'back')
    assert.equal(inputOf({ textEvent: { eventType: 2, eventSource } } as any), 'down')
    assert.equal(inputOf({ textEvent: { eventType: 1, eventSource } } as any), 'up')
    assert.equal(inputOf({ sysEvent: { eventType: 2, eventSource } } as any), 'down')
  }
  assert.equal(inputOf({}), null)
  assert.equal(inputOf({ sysEvent: { eventType: 4 } } as any), 'enter')
})
