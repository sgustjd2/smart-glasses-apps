// 노트북 서버 시험. 와이파이에 열지 않고 127.0.0.1에서만 한다.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { request } from 'node:http'
import { connect, createServer } from 'node:net'
import { fileURLToPath } from 'node:url'
import { WebSocket as RawClient } from 'ws'
import type { Address } from '../local/address.ts'
import type { TeacherState } from '../local/admin.ts'
import { startLaptop } from '../local/server.ts'
import { CLOSE, makeToken, type OpenedRoom, protocolsWith } from '../shared/protocol.ts'
import { host, sleep, student } from './wrangler.ts'

const DIST = fileURLToPath(new URL('../lecture-kit/files', import.meta.url))
const LOOPBACK: Address = { ip: '127.0.0.1', name: '시험', kind: 'lan' }
type Laptop = Awaited<ReturnType<typeof startLaptop>>
const running: Laptop[] = []

async function start(options: Partial<Parameters<typeof startLaptop>[0]> = {}) {
  const laptop = await startLaptop({ dist: DIST, lanPort: 0, adminPort: 0, addresses: () => [LOOPBACK], ...options })
  running.push(laptop)
  return {
    ...laptop,
    url: laptop.origin()!,
    secret: `${laptop.origin()}/t/${laptop.key}`,
    async teacher() { return (await fetch(`${laptop.adminUrl}/api/teacher`)).json() as Promise<TeacherState> },
  }
}
async function open(secret: string, headers = {}): Promise<OpenedRoom> {
  const res = await fetch(`${secret}/api/rooms`, { method: 'POST', headers })
  if (!res.ok) throw new Error(`${res.status}`)
  return res.json() as Promise<OpenedRoom>
}
/** 주소를 다듬지 않고 그대로 보낸다 */
const raw = (url: string, path: string, method = 'GET', headers = {}) => new Promise<{ status: number; body: string }>((resolve, reject) => {
  const { hostname, port } = new URL(url)
  request({ hostname, port, path, method, headers }, (res) => {
    let body = ''
    res.on('data', (d) => (body += d)).on('end', () => resolve({ status: res.statusCode!, body }))
  }).on('error', reject).end()
})

let main: Awaited<ReturnType<typeof start>>
before(async () => { main = await start() })
after(() => Promise.all(running.map((l) => l.stop())))

test('와이파이에는 정해 둔 화면만 열리고, 나머지는 모두 404다', async () => {
  for (const path of ['/', '/qr', '/check', `/t/${main.key}/`]) assert.equal((await raw(main.url, path)).status, 200, path)
  for (const path of [
    '/teacher', '/api/class', '/api/teacher', '/api/address/127.0.0.1', '/api/rooms', '/index.html', '/qr.html', '/_headers', '/assets', '/assets/',
    '/package.json', '/src/main.ts', '/@vite/client', '/@fs/etc/passwd', '/.wrangler/state', '/cdn-cgi/explorer', '/cdn-cgi/handler/scheduled',
    '/../package.json', '/assets/../index.html', '/%2e%2e/package.json', '/assets/..%2f..%2fpackage.json', '//', '/%', 'http://x/teacher',
    '/t', '/t/', `/t/${'0'.repeat(32)}/`, `/t/${main.key}`, `/t/${main.key}/teacher`, `/t/${main.key}/../teacher`,
  ]) assert.equal((await raw(main.url, path)).status, 404, path)
  for (const method of ['POST', 'PUT', 'DELETE', 'OPTIONS']) assert.equal((await raw(main.url, '/', method)).status, 405, method)
  assert.equal((await raw(main.url, '/api/rooms', 'POST')).status, 404, '비밀 주소 없이 방 열기')
})

test('강의실 화면과 수강생이 받는 파일에 강사용 비밀 주소가 없다', async () => {
  const room = await open(main.secret)
  const pages = await Promise.all(['/', '/qr', '/check'].map((p) => raw(main.url, p)))
  const assets = pages.flatMap((p) => [...p.body.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]))
  assert.ok(assets.length >= 3)
  const all = [...pages, ...await Promise.all(assets.map((p) => raw(main.url, p))), await raw(main.adminUrl, '/', 'GET', { host: new URL(main.adminUrl).host })]
  const state = await (await fetch(`${main.adminUrl}/api/class`)).json()
  assert.deepEqual(state, { app: 'lecture-feedback', code: room.code, studentUrl: `${main.url}/#${room.code}` })
  for (const { status, body } of [...all, { status: 200, body: JSON.stringify(state) }]) {
    assert.equal(status, 200)
    assert.ok(!body.includes(main.key) && !body.includes(room.hostKey))
  }
})

test('수강생 100명이 한꺼번에 접속하고, 닫으면 모두 끊긴다', async () => {
  const laptop = await start()
  const room = await open(laptop.secret)
  const h = await host(laptop.secret, room).until((c) => c.get('questions'), '강사 접속')
  const people = Array.from({ length: 100 }, () => student(laptop.url, room.code, makeToken()))
  await Promise.all(people.map((p) => p.until(() => p.get('me'), '수강생 접속')))
  people.forEach((p, i) => p.send({ type: 'react', value: i < 70 ? 'ok' : 'hard', round: 1 }))
  people.slice(0, 20).forEach((p, i) => p.send({ type: 'ask', key: `k${i}`, text: `질문 ${i}` }))
  await h.until((c) => c.get('counts')?.ok === 70 && c.get('counts')?.hard === 30, '반응 100개')
  await h.until((c) => c.get('questions')?.questions.length === 20, '질문 20개')
  assert.equal((await laptop.teacher()).students, 100)
  h.send({ type: 'newRound', round: 1 })
  await Promise.all(people.map((p) => p.until(() => p.get('me')?.round === 2 && p.get('me')?.reaction === null)))
  h.send({ type: 'close' })
  await Promise.all([...people, h].map((p) => p.until(() => p.closeCode === CLOSE.CLOSED, '닫힘')))
  await student(laptop.url, room.code, makeToken()).until((c) => c.closeCode === CLOSE.NO_ROOM, '닫힌 방')
  assert.equal((await laptop.teacher()).code, null)
})

test('수강생은 남의 질문을 받지 못하고, 강사 기능에 닿지 못한다', async () => {
  const laptop = await start()
  const room = await open(laptop.secret)
  const h = await host(laptop.secret, room).until((c) => c.get('counts'))
  const token = makeToken()
  const [a, b] = [student(laptop.url, room.code, makeToken()), student(laptop.url, room.code, token)]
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
  b.ws.send(new Uint8Array([1, 2, 3]))
  b.send({ type: 'react', value: 'ok', round: 1 })
  await h.until((c) => c.get('counts')?.ok === 1)
  assert.deepEqual(h.get('questions')?.questions.map((q) => [q.id, q.done, q.hidden]), [[1, false, false]])
  assert.deepEqual([...new Set([...a.all, ...b.all].map((m) => m.type))].sort(), ['asked', 'me'])

  // 비밀 주소가 없으면 강사 비밀값이 맞아도 연결되지 않고, 비밀 주소가 있어도 비밀값이 틀리면 거절한다.
  await host(laptop.url, room).until((c) => c.closeCode === 1006, '비밀 주소 없음')
  for (const hostKey of [token, '', makeToken()]) {
    const c = await host(laptop.secret, { ...room, hostKey }).until((x) => x.closeCode === CLOSE.NO_ROOM, '틀린 비밀값')
    assert.equal(c.all.length, 0)
  }
})

test('안경 앱을 다시 열어도 쓰던 강의방과 질문이 그대로다. 닫은 뒤에는 새 방이 열린다', async () => {
  const laptop = await start()
  const room = await open(laptop.secret)
  const s = await student(laptop.url, room.code, makeToken()).until((c) => c.get('me'))
  s.send({ type: 'ask', key: 'k', text: '남아 있는 질문' })
  await s.until((c) => c.get('asked'))
  assert.deepEqual(await open(laptop.secret), room)
  const h = await host(laptop.secret, room).until((c) => c.get('questions')?.questions.length === 1, '질문 유지')
  h.send({ type: 'close' })
  await s.until((c) => c.closeCode === CLOSE.CLOSED)
  const next = await open(laptop.secret)
  assert.notEqual(next.code, room.code)
  assert.equal((await host(laptop.secret, next).until((c) => c.get('questions'))).get('questions')!.questions.length, 0)
})

test('보낸 헤더로 주소를 속여도 횟수 제한을 피하지 못한다', async () => {
  const laptop = await start()
  const fake = (i: number) => ({ 'CF-Connecting-IP': `10.1.${i >> 8}.${i & 255}`, 'X-Forwarded-For': `10.1.0.${i & 255}`, Forwarded: `for=10.1.0.${i & 255}` })
  const room = await open(laptop.secret)
  const codes: number[] = []
  for (let from = 0; from < 310; from += 31) {
    await Promise.all(Array.from({ length: 31 }, (_, i) => new Promise<void>((resolve) => {
      const ws = new RawClient(`${laptop.url.replace('http', 'ws')}/api/rooms/GGGGGG/join`, protocolsWith(makeToken()), { headers: fake(from + i) })
      ws.on('close', (code) => { codes.push(code); resolve() }).on('error', () => {})
    })))
  }
  assert.equal(codes.filter((c) => c === CLOSE.NO_ROOM).length, 300)
  assert.equal(codes.filter((c) => c === CLOSE.BUSY).length, 10)
  await host(laptop.secret, room).until((c) => c.get('questions'), '강사는 들어옴')
  const opens = []
  for (let i = 0; i < 6; i++) opens.push(await open(laptop.secret, fake(i)).then(() => 200, (e) => e.message))
  assert.deepEqual(opens, [200, 200, 200, 200, '429', '429'])
})

test('깨진 요청이 와도 서버가 멈추지 않는다', async () => {
  const laptop = await start()
  const room = await open(laptop.secret)
  const port = Number(new URL(laptop.url).port)
  const upgrade = (path: string) => `GET ${path} HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\n`
    + `Sec-WebSocket-Key: AAAAAAAAAAAAAAAAAAAAAA==\r\nSec-WebSocket-Protocol: lecture-feedback, t.${makeToken()}\r\n\r\n`
  await Promise.all([
    '\x00\x01\x02garbage\r\n\r\n', 'GET', 'GET / HTTP/9.9\r\n\r\n', upgrade('/%zz'), upgrade('//'), upgrade('/api/rooms/%E0%A4%A/join'),
    'GET /api/rooms/A/join HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n',
    // 연결한 뒤 규칙에 어긋난 조각을 보낸다.
    `${upgrade(`/api/rooms/${room.code}/join`)}\xff\xff\xff\xff\xff\xff\xff\xff`,
  ].map((text) => new Promise<void>((resolve) => {
    const socket = connect(port, '127.0.0.1', () => socket.write(text, 'latin1'))
    socket.on('error', () => {}).on('close', () => resolve())
    setTimeout(() => socket.destroy(), 300)
  })))
  const big = await student(laptop.url, room.code, makeToken()).until((c) => c.get('me'))
  big.send('x'.repeat(100_000))
  await big.until((c) => c.closeCode, '너무 큰 메시지')
  const flood = await student(laptop.url, room.code, makeToken()).until((c) => c.get('me'))
  for (let i = 0; i < 100; i++) flood.send({ type: 'react', value: i % 2 ? 'ok' : 'hard', round: 1 })
  await flood.until((c) => c.closeCode === CLOSE.BUSY, '쏟아내면 끊음')
  await student(laptop.url, room.code, makeToken()).until((c) => c.get('me'), '계속 접속됨')
})

test('노트북 전용 화면은 다른 이름이나 다른 사이트의 요청을 거절한다', async () => {
  const { adminUrl, url } = main
  const good = new URL(adminUrl).host
  assert.equal((await raw(adminUrl, '/api/teacher', 'GET', { host: good })).status, 200)
  for (const name of ['evil.example', `localhost:${new URL(adminUrl).port}`, new URL(url).host]) {
    assert.equal((await raw(adminUrl, '/api/teacher', 'GET', { host: name })).status, 403, name)
  }
  const post = (headers: object) => raw(adminUrl, '/api/address/127.0.0.1', 'POST', { host: good, ...headers }).then((r) => r.status)
  assert.equal(await post({}), 403)
  assert.equal(await post({ origin: 'http://evil.example' }), 403)
  assert.equal(await post({ origin: `http://${good}` }), 204)
  assert.equal((await fetch(`${adminUrl}/api/address/10.9.9.9`, { method: 'POST', headers: { origin: adminUrl } })).status, 409)
})

test('폰이 접속 확인 화면을 열면 알린다. 노트북이 스스로 연 것은 세지 않는다', async () => {
  await fetch(`${main.url}/check`)
  assert.equal((await main.teacher()).phoneAt, null)
  const other = await start({ isOwn: () => false })
  await fetch(`${other.url}/`)
  assert.equal((await other.teacher()).phoneAt, null)
  await fetch(`${other.url}/check`)
  assert.ok((await other.teacher()).phoneAt)
})

test('와이파이가 끊겼다 돌아오면 같은 주소로 잇고, 주소가 바뀌면 알린다. 방과 질문은 남는다', async () => {
  let list: Address[] = [LOOPBACK]
  const laptop = await start({ addresses: () => list, graceMs: 50 })
  const room = await open(laptop.secret)
  const s = await student(laptop.url, room.code, makeToken()).until((c) => c.get('me'))
  s.send({ type: 'ask', key: 'k', text: '질문' })
  await s.until((c) => c.get('asked'))
  await sleep(1100)

  list = []
  await laptop.checkAddress()
  await s.until((c) => c.closeCode, '끊김')
  const offline = await laptop.teacher()
  assert.deepEqual([offline.appUrl, offline.studentUrl, offline.code], [null, null, room.code])

  list = [LOOPBACK]
  await laptop.checkAddress()
  const back = await laptop.teacher()
  assert.deepEqual([back.studentUrl, back.moved], [`${laptop.url}/#${room.code}`, false])

  // 다른 주소 대신 같은 컴퓨터의 다른 이름을 쓴다.
  list = [{ ...LOOPBACK, ip: 'localhost' }]
  await laptop.checkAddress()
  await sleep(60)
  await laptop.checkAddress()
  const moved = await laptop.teacher()
  assert.equal(moved.moved, true)
  assert.deepEqual(await open(`${laptop.origin()}/t/${laptop.key}`), room)
  await host(`${laptop.origin()}/t/${laptop.key}`, room).until((c) => c.get('questions')?.questions.length === 1, '질문 유지')
})

test('강의 중에는 쓰던 주소가 잠깐 사라져도 다른 주소로 옮기지 않는다', async () => {
  const other: Address = { ...LOOPBACK, ip: 'localhost' }
  let list = [LOOPBACK, other]
  const laptop = await start({ addresses: () => list })
  await open(laptop.secret)
  list = [other]
  await laptop.checkAddress()
  assert.equal(laptop.origin(), null)
  list = [other, LOOPBACK]
  await laptop.checkAddress()
  assert.equal(laptop.origin(), laptop.url)
  // 강사가 직접 고르면 바로 옮긴다.
  assert.equal((await fetch(`${laptop.adminUrl}/api/address/127.0.0.1`, { method: 'POST', headers: { origin: laptop.adminUrl } })).status, 204)
})

test('연결을 끝내지 않는 접속이 있어도 주소를 바꿀 수 있다', async () => {
  let list = [LOOPBACK]
  const laptop = await start({ addresses: () => list, graceMs: 0 })
  const socket = connect({ port: Number(new URL(laptop.url).port), host: '127.0.0.1', allowHalfOpen: true })
  socket.on('error', () => {})
  socket.write('GET /none HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n')
  await new Promise((r) => socket.once('data', r))
  list = [{ ...LOOPBACK, ip: 'localhost' }]
  const done = await Promise.race([laptop.checkAddress().then(() => true), sleep(2000)])
  socket.destroy()
  assert.equal(done, true)
  assert.match(laptop.origin()!, /localhost/)
})

test('다른 프로그램이 포트를 쓰고 있으면 다음 포트를 쓴다', async () => {
  const blocker = createServer()
  await new Promise<void>((r) => blocker.listen(5238, '127.0.0.1', r))
  const laptop = await start({ lanPort: 5238 })
  assert.equal(laptop.url, 'http://127.0.0.1:5239')
  await new Promise((r) => blocker.close(r))
})

test('운영체제가 포트를 막아 두었으면 빈 포트를 쓴다', async () => {
  // 1~10번 포트는 관리자만 열 수 있어 EACCES가 난다. 윈도우가 포트를 미리 잡아 둔 때와 같은 오류다.
  const laptop = await start({ lanPort: 1, adminPort: 1 })
  assert.ok(Number(new URL(laptop.url).port) > 1023 && Number(new URL(laptop.adminUrl).port) > 1023)
  await open(laptop.secret)
})

test('강의방 시간이 지나면 저절로 닫힌다', async () => {
  const laptop = await start({ ttlMs: 500 })
  const room = await open(laptop.secret)
  const s = await student(laptop.url, room.code, makeToken()).until((c) => c.get('me'))
  await s.until((c) => c.closeCode === CLOSE.CLOSED, '만료')
  assert.equal((await laptop.teacher()).code, null)
})
