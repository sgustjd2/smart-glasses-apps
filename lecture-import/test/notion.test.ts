import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createNotion, NotionError } from '../server/notion.ts'
import { block, h, p, text } from './blocks.ts'

const ID = '0'.repeat(31) + '1'
type Reply = { status?: number; headers?: Record<string, string>; body: unknown }

/** 정해 둔 응답을 주고 요청을 기록하는 가짜 노션 */
function fake(reply: (path: string, call: number) => Reply) {
  const calls: { path: string; method: string; headers: Headers; body: unknown }[] = []
  const waits: number[] = []
  const notion = createNotion({
    token: 'fake-token',
    fetch: async (url, init) => {
      const path = String(url).replace('https://api.notion.com/v1', '')
      calls.push({ path, method: init?.method ?? 'GET', headers: new Headers(init?.headers), body: init?.body && JSON.parse(String(init.body)) })
      const { status = 200, headers, body } = reply(path, calls.length)
      return new Response(JSON.stringify(body), { status, headers })
    },
    wait: async (ms) => void waits.push(ms),
  })
  return { notion, calls, waits }
}
const list = (results: unknown[], next: string | null = null) => ({ body: { object: 'list', results, has_more: !!next, next_cursor: next } })
const page = (title: string, extra: object = {}) => ({ object: 'page', id: ID, in_trash: false, properties: { 이름: { type: 'title', title: text(title) } }, ...extra })
const rejects = (promise: Promise<unknown>, code: string) =>
  assert.rejects(promise, (e) => e instanceof NotionError && e.code === code)

test('강의안 목록을 이어서 읽고, 버린 페이지는 빼고, 제목이 없는 응답도 견딘다', async () => {
  const { notion, calls } = fake((_, n) => n === 1
    ? list([page('가상 강의 1', { last_edited_time: '2026-12-01T00:00:00.000Z' }), page('버린 것', { in_trash: true })], 'c2')
    : list([{ object: 'page', id: ID }]))
  assert.deepEqual(await notion.list(), [
    { id: ID, title: '가상 강의 1', editedAt: '2026-12-01T00:00:00.000Z' },
    { id: ID, title: '', editedAt: null },
  ])
  assert.equal(calls[0].path, '/search')
  assert.equal(calls[0].headers.get('authorization'), 'Bearer fake-token')
  assert.equal(calls[0].headers.get('notion-version'), '2026-12-01')
  assert.deepEqual((calls[0].body as { filter: unknown }).filter, { property: 'object', value: 'page' })
  assert.equal((calls[1].body as { start_cursor: string }).start_cursor, 'c2')
})

test('100개가 넘는 블록과 안쪽 블록을 순서대로 모두 읽는다', async () => {
  const all = [h(1, '도입 5분'), ...Array.from({ length: 129 }, (_, i) => ({ ...p(`문장 ${i}`), id: `b${i}` }))]
  const toggle = { ...block('toggle', '접힌 글'), id: 'toggle', has_children: true }
  const { notion, calls } = fake((path) => {
    if (path.startsWith('/pages/')) return { body: page('가상 강의') }
    if (path.startsWith('/blocks/toggle/')) return path.includes('start_cursor=t2') ? list([p('안쪽 2')]) : list([p('안쪽 1')], 't2')
    return path.includes('start_cursor=c2') ? list([...all.slice(100), toggle]) : list(all.slice(0, 100), 'c2')
  })
  const { title, blocks } = await notion.read(ID)
  assert.equal(title, '가상 강의')
  assert.equal(blocks.length, 131)
  assert.deepEqual(blocks[130].children, [p('안쪽 1'), p('안쪽 2')])
  assert.ok(calls.every((c) => c.method === 'GET'))
})

test('하위 페이지와 데이터베이스 안으로는 들어가지 않는다', async () => {
  const child = { type: 'child_page', id: 'child', has_children: true, child_page: { title: '하위' } }
  const { notion, calls } = fake((path) => (path.startsWith('/pages/') ? { body: page('가') } : list([child])))
  await notion.read(ID)
  assert.equal(calls.length, 2)
})

test('연결되지 않은 동기화 블록은 표시만 하고 나머지를 읽는다', async () => {
  const synced = { ...block('synced_block'), id: 'synced', has_children: true }
  const { notion } = fake((path) => {
    if (path.startsWith('/pages/')) return { body: page('가') }
    if (path.startsWith('/blocks/synced/')) return { status: 404, body: { code: 'object_not_found' } }
    return list([synced, p('나')])
  })
  const { blocks } = await notion.read(ID)
  assert.equal(blocks[0].unreadable, true)
  assert.equal(blocks.length, 2)
})

test('다른 블록을 읽다가 실패하면 잘린 강의안을 주지 않는다', async () => {
  const toggle = { ...block('toggle', '가'), id: 'toggle', has_children: true }
  const { notion } = fake((path) => {
    if (path.startsWith('/pages/')) return { body: page('가') }
    if (path.startsWith('/blocks/toggle/')) return { status: 404, body: { code: 'object_not_found' } }
    return list([toggle])
  })
  await rejects(notion.read(ID), 'not_found')
})

test('요청이 많다는 응답이면 알려 준 만큼 기다렸다가 다시 한다', async () => {
  const { notion, waits } = fake((_, n) => (n === 1 ? { status: 429, headers: { 'retry-after': '2' }, body: {} } : list([])))
  assert.deepEqual(await notion.list(), [])
  assert.deepEqual(waits, [2000])
})

test('계속 거절되거나 너무 오래 기다려야 하면 포기한다', async () => {
  const busy = fake(() => ({ status: 429, headers: { 'retry-after': '1' }, body: {} }))
  await rejects(busy.notion.list(), 'busy')
  assert.equal(busy.calls.length, 3)
  const long = fake(() => ({ status: 429, headers: { 'retry-after': '600' }, body: {} }))
  await rejects(long.notion.list(), 'busy')
  assert.deepEqual(long.waits, [])
})

test('오류 종류를 나눈다', async () => {
  for (const [status, code] of [[401, 'token'], [403, 'token'], [404, 'not_found'], [500, 'notion']] as const) {
    await rejects(fake(() => ({ status, body: { message: '비밀 본문' } })).notion.list(), code)
  }
  await rejects(fake(() => ({ body: page('가', { in_trash: true }) })).notion.read(ID), 'not_found')
  const offline = createNotion({ token: 'x', fetch: async () => { throw new TypeError('fetch failed') }, wait: async () => {} })
  await rejects(offline.list(), 'notion')
})

test('끝없이 이어지는 강의안은 150번에서 멈춘다', async () => {
  const { notion, calls } = fake((path) => (path.startsWith('/pages/') ? { body: page('가') } : list([p('가')], 'again')))
  await rejects(notion.read(ID), 'too_big')
  assert.equal(calls.length, 150)
})
