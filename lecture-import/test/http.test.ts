import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { after, before, test } from 'node:test'
import { createFakeFetch, FAKE_LECTURES } from '../server/fake.ts'
import { createHttp } from '../server/http.ts'
import { createNotion, NotionError } from '../server/notion.ts'

const KEY = 'test-key-'.repeat(4)
const auth = { authorization: `Bearer ${KEY}` }
const logs: string[] = []
const server = createHttp(createNotion({ token: 'fake', fetch: createFakeFetch(), wait: async () => {} }), KEY, (line) => logs.push(line))
let base = ''

before(async () => {
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})
after(() => server.close())

test('연결 코드가 없거나 틀리면 거절한다', async () => {
  for (const headers of [{} as Record<string, string>, { authorization: 'Bearer wrong' }, { authorization: KEY }]) {
    const res = await fetch(`${base}/lectures`, { headers })
    assert.equal(res.status, 401)
    assert.deepEqual(await res.json(), { error: 'key' })
  }
})

test('목록과 변환 결과를 준다', async () => {
  const res = await fetch(`${base}/lectures`, { headers: auth })
  assert.equal(res.headers.get('cache-control'), 'no-store')
  const { lectures } = await res.json()
  assert.equal(lectures.length, FAKE_LECTURES.length)
  const lecture = await (await fetch(`${base}/lectures/${lectures[0].id}`, { headers: auth })).json()
  assert.equal(lecture.title, lectures[0].title)
  assert.ok(lecture.sections.length > 1)
  assert.deepEqual(Object.keys(lecture).sort(), ['sections', 'title', 'warnings'])
})

test('쓰기, 다른 주소, 잘못된 ID는 받지 않는다', async () => {
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
    assert.equal((await fetch(`${base}/lectures`, { method, headers: auth })).status, 404)
  }
  for (const path of ['/', '/lectures/', '/lectures/abc', `/lectures/${'0'.repeat(32)}/more`, '/lectures/..%2Fusers']) {
    assert.equal((await fetch(base + path, { headers: auth })).status, 404, path)
  }
})

test('앱 화면에서 부를 수 있게 사전 요청에 답한다', async () => {
  const res = await fetch(`${base}/lectures`, { method: 'OPTIONS' })
  assert.equal(res.status, 204)
  assert.equal(res.headers.get('access-control-allow-origin'), '*')
  assert.equal(res.headers.get('access-control-allow-headers'), 'authorization')
  assert.equal(res.headers.get('access-control-allow-methods'), 'GET')
})

test('오류 종류만 알리고 로그에 내용과 페이지 ID를 남기지 않는다', async () => {
  const id = 'a'.repeat(32)
  const seen: string[] = []
  const failing = createHttp({
    list: async () => { throw new Error('비밀 제목') },
    read: async () => { throw new NotionError('busy') },
  }, KEY, (line) => seen.push(line))
  await new Promise<void>((done) => failing.listen(0, '127.0.0.1', done))
  const url = `http://127.0.0.1:${(failing.address() as AddressInfo).port}`
  const internal = await fetch(`${url}/lectures`, { headers: auth })
  assert.deepEqual([internal.status, await internal.json()], [500, { error: 'internal' }])
  const busy = await fetch(`${url}/lectures/${id}`, { headers: auth })
  assert.deepEqual([busy.status, await busy.json()], [503, { error: 'busy' }])
  failing.close()
  assert.deepEqual(seen, ['요청 실패: internal', '요청 실패: busy'])
  assert.deepEqual(logs, [])
})
