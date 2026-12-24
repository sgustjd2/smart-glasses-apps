// 노트북 서버 시험. 와이파이에 열지 않고 127.0.0.1에서만 한다.
import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { request } from 'node:http'
import { join } from 'node:path'
import { WebSocket } from 'ws'
import type { TeacherState } from '../local/admin.ts'
import { startLaptop } from '../local/server.ts'
import type { State } from '../shared/protocol.ts'

const DIST = join(import.meta.dirname, '../slide-kit/files')
const FAKE = join(import.meta.dirname, 'fake-powershell.mjs')
const running: Awaited<ReturnType<typeof startLaptop>>[] = []
after(() => Promise.all(running.map((l) => l.stop())))

async function start(options = {}) {
  const laptop = await startLaptop({ dist: DIST, lanPort: 0, adminPort: 0, addresses: () => [{ ip: '127.0.0.1', name: '시험', kind: 'lan' as const }], ...options })
  running.push(laptop)
  const teacher = async () => (await fetch(`${laptop.adminUrl}/api/teacher`)).json() as Promise<TeacherState>
  return { ...laptop, lan: laptop.origin()!, teacher }
}
const raw = (url: string, path: string, method = 'GET', headers = {}) => new Promise<number>((resolve, reject) => {
  const { hostname, port } = new URL(url)
  request({ hostname, port, path, method, headers }, (res) => { res.resume(); resolve(res.statusCode!) }).on('error', reject).end()
})
async function until<T>(what: () => T | Promise<T>, ms = 4000): Promise<NonNullable<T>> {
  for (const end = Date.now() + ms; ;) {
    const v = await what()
    if (v) return v as NonNullable<T>
    if (Date.now() > end) throw new Error(`기다려도 안 됨: ${what}`)
    await new Promise((r) => setTimeout(r, 15))
  }
}
async function client(url: string, origin?: string) {
  const ws = new WebSocket(url, { origin })
  const got: any[] = []
  ws.on('message', (d) => got.push(JSON.parse(`${d}`)))
  await new Promise((resolve, reject) => ws.once('open', resolve).once('error', reject))
  return { ws, got, send: (m: unknown) => ws.send(typeof m === 'string' ? m : JSON.stringify(m)) }
}
type Laptop = Awaited<ReturnType<typeof start>>
const glasses = (l: Laptop) => client(`${l.lan.replace('http', 'ws')}/t/${l.key}/ws`)
const stage = (l: Laptop) => client(`${l.adminUrl.replace('http', 'ws')}/stage`, l.adminUrl)
const deck = (index: number, total = 3) => ({ type: 'deck', deck: { index, total, title: `${index}장`, note: '한글 노트', nextTitle: '', last: index === total } })
const go = (dir: string, at = Date.now()) => ({ type: 'go', dir, at })

test('접근 제한: 와이파이에는 접속 확인과 비밀 주소만, 노트북 화면은 127.0.0.1의 같은 출처만', async () => {
  const l = await start()
  assert.equal(await raw(l.lan, '/check'), 200)
  assert.equal(await raw(l.lan, `/t/${l.key}/`), 200)
  for (const path of ['/', '/teacher', '/api/teacher', '/stage', '/pdf/cmaps/KSCms-UHC-H.bcmap', '/server.mjs', `/t/${'0'.repeat(32)}/`, `/t/${l.key}`, `/t/${l.key}/../teacher`, '/%', '//']) {
    assert.equal(await raw(l.lan, path), 404, path)
  }
  for (const path of ['/', '/teacher', '/pdf/cmaps/KSCms-UHC-H.bcmap', '/pdf/wasm/openjpeg.wasm']) assert.equal(await raw(l.adminUrl, path), 200, path)
  assert.equal(await raw(l.adminUrl, '/teacher', 'GET', { Host: 'evil.example' }), 403)
  assert.equal(await raw(l.adminUrl, '/api/timer', 'POST', { Origin: 'http://evil.example' }), 403)
  await assert.rejects(client(`${l.adminUrl.replace('http', 'ws')}/stage`, 'http://evil.example'), /403/)
  await assert.rejects(client(`${l.adminUrl.replace('http', 'ws')}/stage`), /403/)
  await assert.rejects(client(`${l.lan.replace('http', 'ws')}/t/${'0'.repeat(32)}/ws`), /404/)
  const page = await (await fetch(l.adminUrl)).text()
  assert.ok(!page.includes(l.key), '발표 화면에는 비밀 주소가 없다')
})

test('PDF: 안경에서 밀면 발표 화면이 넘어가고, 바뀐 노트가 안경에 온다', async () => {
  const l = await start()
  const g = await glasses(l)
  assert.equal((await until(() => g.got[0])).deck, null)
  g.send(go('next'))
  const s = await stage(l)
  s.send(deck(1))
  const state: State = await until(() => g.got.find((m) => m.deck))
  assert.equal(state.deck!.note, '한글 노트')
  g.send(go('next'))
  assert.deepEqual(await until(() => s.got[0]), { type: 'go', dir: 'next' })
  s.send(deck(3))
  await until(() => g.got.find((m) => m.deck?.index === 3))
  g.send(go('next')) // 마지막이라 버린다
  g.send(go('prev', Date.now() - 3000)) // 늦게 도착해 버린다
  g.send('이상한 글')
  g.send(go('prev'))
  await until(() => s.got[1])
  await new Promise((r) => setTimeout(r, 80))
  assert.deepEqual(s.got, [{ type: 'go', dir: 'next' }, { type: 'go', dir: 'prev' }])
  assert.deepEqual([(await l.teacher()).source, (await l.teacher()).slide, (await l.teacher()).glasses], ['pdf', '3/3', 1])

  // 다른 창에서 새 발표를 열면 그쪽만 넘어간다.
  const s2 = await stage(l)
  s2.send(deck(1))
  await until(() => s.got.find((m) => m.type === 'replaced'))
  g.send(go('next'))
  await until(() => s2.got[0])
  assert.equal(s.got.length, 3)
  s2.ws.close()
  await until(() => g.got.at(-1).deck === null)
})

test('남은 시간: 정하고, 발표를 시작하면 재기 시작한다', async () => {
  const l = await start()
  const g = await glasses(l)
  const s = await stage(l)
  const post = (path: string) => raw(l.adminUrl, path, 'POST', { Origin: l.adminUrl })
  assert.equal(await post('/api/minutes/601'), 409)
  assert.equal(await post('/api/minutes/50'), 204)
  assert.equal((await l.teacher()).leftMs, null)
  s.send(deck(1))
  s.send({ type: 'start' })
  const left = (await until(() => g.got.find((m) => m.leftMs !== null))).leftMs
  assert.ok(left > 49.9 * 60_000 && left <= 50 * 60_000)
  assert.equal(await post('/api/minutes/0'), 204)
  assert.equal((await l.teacher()).minutes, null)
})

test('파워포인트(가짜 프로그램): 애니메이션을 거쳐 넘기고, 마지막에서 쇼를 끝내지 않는다', async () => {
  const l = await start({ powerpoint: [process.execPath, FAKE, 'busy'] })
  const g = await glasses(l)
  const at = (n: number) => until(() => g.got.at(-1)?.deck?.index === n)
  await at(1)
  assert.equal(g.got.at(-1).deck.note, '노트 1\n둘째 줄\n셋째')
  g.send(go('next'))
  await at(2)
  g.send(go('next'))
  await new Promise((r) => setTimeout(r, 100))
  assert.equal(g.got.at(-1).deck.index, 2, '애니메이션이 먼저 나온다')
  g.send(go('next'))
  await at(3)
  g.send(go('next'))
  await new Promise((r) => setTimeout(r, 600))
  assert.equal((await l.teacher()).powerpoint, 'showing')
  g.send(go('prev'))
  await at(2)
})

test('파워포인트 프로그램이 죽으면 알리고, 없는 프로그램이어도 서버는 돈다', async () => {
  const [a, b, c] = await Promise.all([start({ powerpoint: [process.execPath, FAKE, 'die'] }), start({ powerpoint: ['/없는/프로그램'] }), start({ powerpoint: [process.execPath, FAKE, 'none'] })])
  await until(async () => (await a.teacher()).powerpoint === 'failed')
  await until(async () => (await b.teacher()).powerpoint === 'failed')
  assert.equal((await a.teacher()).source, null)
  assert.equal((await c.teacher()).powerpoint, 'waiting')
})
