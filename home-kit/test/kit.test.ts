import assert from 'node:assert/strict'
import { request } from 'node:http'
import type { AddressInfo } from 'node:net'
import { test } from 'node:test'
import { APPS } from '../local/apps.ts'
import { createHome } from '../local/home.ts'
import { page, type Row } from '../local/page.ts'
import { connect, disconnect, look, type Net, type Run, stateOf } from '../local/tailscale.ts'

/** 가짜 Tailscale. web은 이미 열린 주소 */
function fake(web: Record<string, string> = {}, change: object = {}, funnel: Record<string, boolean> = {}) {
  const calls: string[] = []
  const run: Run = async (args) => {
    if (args[0] === 'status') return JSON.stringify({ BackendState: 'Running', Self: { DNSName: 'me.example.ts.net.' }, CertDomains: ['me.example.ts.net'], ...change })
    if (args[1] === 'status') return JSON.stringify({ Web: Object.fromEntries(Object.entries(web).map(([p, to]) => [`me.example.ts.net:${p}`, { Handlers: { '/': { Proxy: to } } }])), AllowFunnel: funnel })
    calls.push(args.join(' '))
    return ''
  }
  return { run, calls }
}
const NET: Net = { host: 'me.example.ts.net', problem: '', web: {}, open: [] }
const row = (id: string): Row => ({ app: APPS.find((a) => a.id === id)!, broken: '', keyed: false })

test('앱마다 포트와 주소가 다르다', () => {
  assert.equal(new Set(APPS.map((a) => a.port)).size, APPS.length)
  assert.equal(new Set(APPS.map((a) => a.https)).size, APPS.length)
})
test('비어 있는 주소만 열고, 다른 데 쓰는 주소는 열지도 닫지도 않는다', async () => {
  const free = fake()
  assert.equal(await connect(8449, 5375, free.run), '')
  assert.deepEqual(free.calls, ['serve --bg --https=8449 5375'])
  const other = fake({ 8449: 'http://127.0.0.1:9999' })
  assert.match(await connect(8449, 5375, other.run), /이미/)
  assert.equal(await disconnect(8449, 5375, other.run), '')
  assert.deepEqual(other.calls, [])
  const temporary: Run = async (args) => (args[1] === 'status' ? JSON.stringify({ Foreground: { a: { Web: { 'me.example.ts.net:8449': {} } } } }) : other.run(args))
  assert.match(await connect(8449, 5375, temporary), /이미/)
  assert.deepEqual(other.calls, [])
  const ours = fake({ 8449: 'http://127.0.0.1:5375' })
  assert.equal(await connect(8449, 5375, ours.run), '')
  await disconnect(8449, 5375, ours.run)
  assert.deepEqual(ours.calls, ['serve --https=8449 off'])
  const open = fake({ 8449: 'http://127.0.0.1:5375' }, {}, { 'me.example.ts.net:8449': true })
  assert.equal(stateOf(await look(open.run), 8449, 5375), 'public')
})
test('Tailscale이 없거나 꺼져 있거나 설정이 덜 됐으면 할 일을 알린다', async () => {
  assert.match((await look(async () => { throw new Error('없음') })).problem, /설치/)
  assert.match((await look(fake({}, { BackendState: 'Stopped' }).run)).problem, /켜고 로그인/)
  assert.match((await look(fake({}, { CertDomains: null }).run)).problem, /HTTPS/)
  assert.equal((await look(fake().run)).problem, '')
})
test('안내 화면: 준비된 앱만 QR이 나오고 글은 그대로 넣지 않는다', () => {
  const on = page([row('checklist')], { ...NET, web: { 8457: 'http://127.0.0.1:5407' } }, {})
  assert.match(on, /<svg/)
  assert.match(on, /그만 쓰기/)
  assert.doesNotMatch(page([row('checklist')], NET, {}), /<svg/)
  assert.match(page([row('split-bill')], { ...NET, web: { 8447: 'http://127.0.0.1:5345' } }, {}), /me\.example\.ts\.net:8447<\/code>|me&#46;|:8447\/api\/message/)
  assert.match(page([row('bus-arrival')], NET, {}), /공공데이터포털 인증키/)
  assert.match(page([row('live-chat')], NET, {}), /type="password"[^>]*유튜브 API 키/)
  assert.doesNotMatch(page([{ ...row('live-chat'), keyed: true }], NET, {}), /type="password"/)
  assert.match(page([row('daily-words')], NET, { ollama: 'Ollama를 켜세요' }), /Ollama를 켜세요/)
  assert.doesNotMatch(page([], NET, {}, '<script>'), /<script>/)
})
test('다른 웹사이트는 버튼을 대신 누를 수 없다', async () => {
  const done: string[] = []
  const sent: string[] = []
  const home = createHome({ rows: () => [row('checklist'), row('live-chat')], look: async () => NET, needs: async () => ({}), connect: async (a) => { done.push(a.id); return '' }, disconnect: async () => '', setKey: async (a, k) => { done.push(`${a.id}:${k}`) } })
  await new Promise<void>((ok) => home.listen(0, '127.0.0.1', ok))
  const { port } = home.address() as AddressInfo
  const ask = (method: string, path: string, headers = {}, body = '') => new Promise<number>((ok, no) => { request({ port, host: '127.0.0.1', path, method, headers }, (res) => { res.resume(); if (res.headers.location) sent.push(res.headers.location); ok(res.statusCode!) }).on('error', no).end(body) })
  const origin = `http://127.0.0.1:${port}`
  assert.equal(await ask('GET', '/'), 200)
  assert.equal(await ask('GET', '/', { host: 'evil.example' }), 403)
  assert.equal(await ask('POST', '/connect', { origin: 'https://evil.example' }, 'id=checklist'), 403)
  assert.equal(await ask('POST', '/connect', {}, 'id=checklist'), 403)
  assert.deepEqual(done, [])
  assert.equal(await ask('POST', '/connect', { origin }, 'id=checklist'), 303)
  assert.equal(await ask('POST', '/connect', { origin }, 'id=nope'), 404)
  assert.equal(await ask('POST', '/key', { origin }, 'id=live-chat&key=+abc+'), 303)
  assert.equal(await ask('POST', '/key', { origin }, 'key=abc'), 404)
  assert.deepEqual(done, ['checklist', 'live-chat:abc'])
  assert.deepEqual(sent, ['/#checklist', '/#live-chat'])
  home.close()
})

test('주소를 만든 앱은 맨 위에 한 번만 나온다', () => {
  const html = page([row('checklist'), row('rain-alert')], { ...NET, web: { 8457: 'http://127.0.0.1:5407' } }, {})
  assert.ok(html.indexOf('지금 쓰는 앱') < html.indexOf('id="checklist"') && html.indexOf('id="checklist"') < html.indexOf('id="rain-alert"'))
  assert.equal(html.split('id="checklist"').length, 2)
})
