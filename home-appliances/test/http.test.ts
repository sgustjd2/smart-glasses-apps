import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import type { Server } from 'node:http'
import { createHttp } from '../server/http.ts'
import { createLg, LgError } from '../server/lg.ts'

const KEY = 'k'.repeat(32)
const calls: string[] = []
let server: Server
let base = ''

before(async () => {
  server = createHttp({
    list: async () => ({ appliances: [], problem: null }),
    control: async (id, action) => { calls.push(`${id}:${action}`); return { result: 'confirmed', reason: '', appliance: null } },
  }, KEY)
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})
after(() => server.close())

const auth = { authorization: `Bearer ${KEY}` }
const post = (path: string, body: string, headers = auth) => fetch(base + path, { method: 'POST', headers, body })

test('비밀값이 없거나 틀리면 401이고 아무것도 실행하지 않는다', async () => {
  assert.equal((await fetch(`${base}/appliances`)).status, 401)
  assert.equal((await fetch(`${base}/appliances`, { headers: { authorization: 'Bearer wrong' } })).status, 401)
  assert.equal((await post('/appliances/ab12/power', '{"action":"on"}', { authorization: KEY })).status, 401)
  assert.equal((await fetch(`${base}/anything`)).status, 401)
  assert.deepEqual(calls, [])
})

test('사전 요청은 인증 없이 답하고 오류에도 CORS 헤더가 있다', async () => {
  const res = await fetch(`${base}/appliances`, { method: 'OPTIONS' })
  assert.equal(res.status, 204)
  assert.match(res.headers.get('access-control-allow-headers')!, /authorization/)
  assert.equal((await fetch(`${base}/appliances`)).headers.get('access-control-allow-origin'), '*')
})

test('목록과 제어', async () => {
  assert.deepEqual(await (await fetch(`${base}/appliances`, { headers: auth })).json(), { appliances: [], problem: null })
  assert.equal((await post('/appliances/ab12/power', '{"action":"off"}')).status, 200)
  assert.deepEqual(calls, ['ab12:off'])
})

test('켜기·끄기 말고는 받지 않는다', async () => {
  for (const body of ['', '{', 'null', '{"action":"START"}', '{"action":"toggle"}', 'x'.repeat(5000)]) {
    assert.equal((await post('/appliances/ab12/power', body)).status, 400, body.slice(0, 20))
  }
  assert.equal((await fetch(`${base}/appliances/ab12/power`, { headers: auth })).status, 404)
  assert.equal((await post('/devices/ab12/control', '{}')).status, 404)
  assert.equal(calls.length, 1)
})

test('LG 요청 형식과 오류 해석', async () => {
  const seen: { url: string; init: RequestInit }[] = []
  let reply = () => Response.json({ response: [{ deviceId: 'd' }] })
  const lg = createLg({ token: 'test-token', country: 'KR' }, async (url, init) => {
    seen.push({ url: String(url), init: init! })
    return reply()
  })
  assert.deepEqual(await lg.devices(), [{ deviceId: 'd' }])
  const h = new Headers(seen[0].init.headers)
  assert.equal(seen[0].url, 'https://api-kic.lgthinq.com/devices')
  assert.equal(h.get('authorization'), 'Bearer test-token')
  assert.equal(h.get('x-country'), 'KR')
  assert.match(h.get('x-message-id')!, /^[\w-]{22}$/)
  assert.equal(h.get('x-client-id')!.includes('test-token'), false)

  reply = () => Response.json({ response: {} })
  await lg.control('a/b', { operation: {} })
  assert.equal(seen[1].url, 'https://api-kic.lgthinq.com/devices/a%2Fb/control')
  assert.equal(new Headers(seen[1].init.headers).get('x-conditional-control'), 'true')
  assert.equal(new Headers(seen[1].init.headers).get('x-client-id'), h.get('x-client-id'))

  reply = () => Response.json({ error: { code: '1222', message: 'Not connected device' } }, { status: 416 })
  await assert.rejects(lg.state('d'), (e) => e instanceof LgError && e.code === '1222')
  reply = () => new Response('<html>', { status: 502 })
  await assert.rejects(lg.state('d'), (e) => e instanceof LgError && e.code === null && e.status === 502)
})
