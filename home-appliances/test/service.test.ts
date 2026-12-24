import test from 'node:test'
import assert from 'node:assert/strict'
import { LgError, type LgApi } from '../server/lg.ts'
import { createService } from '../server/service.ts'

const profile = {
  property: { operation: { airConOperationMode: { type: 'enum', mode: ['r', 'w'], value: { w: ['POWER_ON', 'POWER_OFF'] } } } },
}

function setup(over: Partial<LgApi> = {}, type = 'DEVICE_AIR_CONDITIONER') {
  const lg = { power: 'POWER_ON', mode: 'COOL', sent: [] as unknown[], reads: 0, lists: 0 }
  let now = 1_000_000
  const api: LgApi = {
    devices: async () => {
      lg.lists++
      return [{ deviceId: 'SECRET-DEVICE-ID', deviceInfo: { deviceType: type, alias: ' 거실  에어컨 ' } }]
    },
    profile: async () => profile,
    state: async () => {
      lg.reads++
      return { operation: { airConOperationMode: lg.power }, airConJobMode: { currentJobMode: lg.mode } }
    },
    control: async (_id, payload) => {
      lg.sent.push(payload)
      lg.power = (payload as any).operation.airConOperationMode
    },
    ...over,
  }
  const service = createService(api, { now: () => now, sleep: async (ms) => { now += ms } })
  return { lg, service, tick: (ms: number) => { now += ms } }
}
const firstId = async (s: ReturnType<typeof setup>['service']) => (await s.list()).appliances![0].id

test('목록: LG 가전 ID를 내보내지 않는다', async () => {
  const { service } = setup()
  const res = await service.list()
  assert.equal(JSON.stringify(res).includes('SECRET'), false)
  const [{ id, ...rest }] = res.appliances!
  assert.match(id, /^[0-9a-f]{16}$/)
  assert.deepEqual(rest, { name: '거실 에어컨', link: 'ok', power: 'on', summary: '냉방', ageMs: 0, actions: ['off'] })
  assert.equal(res.problem, null)
})

test('30초 안에는 LG를 다시 부르지 않고 값의 나이를 알려 준다', async () => {
  const { service, lg, tick } = setup()
  await Promise.all([service.list(), service.list()])
  tick(20_000)
  assert.equal((await service.list()).appliances![0].ageMs, 20_000)
  assert.equal(lg.reads, 1)
  tick(11_000)
  await service.list()
  assert.equal(lg.reads, 2)
  assert.equal(lg.lists, 1)
})

test('가전 연결 끊김과 읽기 실패를 구분한다', async () => {
  let error: Error | null = new LgError('1222', 400)
  const { service, tick } = setup({
    state: async () => { if (error) throw error; return { operation: { airConOperationMode: 'POWER_ON' } } },
  })
  let a = (await service.list()).appliances![0]
  assert.deepEqual([a.link, a.actions], ['offline', []])
  error = null
  tick(60_000)
  assert.equal((await service.list()).appliances![0].link, 'ok')
  error = new LgError(null, 503)
  tick(60_000)
  const res = await service.list()
  a = res.appliances![0]
  assert.deepEqual([a.link, a.power, a.ageMs, a.actions], ['error', 'on', 60_000, []])
  assert.equal(res.problem, 'lg-down')
})

test('호출 한도를 넘으면 10분 동안 LG를 부르지 않는다', async () => {
  let calls = 0
  const { service, tick } = setup({ state: async () => { calls++; throw new LgError('1306', 400) } })
  assert.equal((await service.list()).problem, 'lg-limit')
  tick(5 * 60_000)
  assert.equal((await service.list()).problem, 'lg-limit')
  assert.equal(calls, 1)
  tick(6 * 60_000)
  await service.list()
  assert.equal(calls, 2)
})

test('목록을 못 읽으면 토큰 문제와 접속 문제를 나눠 알린다', async () => {
  assert.deepEqual(await setup({ devices: async () => { throw new LgError('1218', 401) } }).service.list(),
    { appliances: null, problem: 'lg-auth' })
  assert.deepEqual(await setup({ devices: async () => { throw new TypeError('fetch failed') } }).service.list(),
    { appliances: null, problem: 'lg-down' })
})

test('제어: 다시 읽어 확인해야 성공', async () => {
  const { service, lg } = setup()
  const res = await service.control(await firstId(service), 'off')
  assert.equal(res.result, 'confirmed')
  assert.deepEqual([res.appliance!.power, res.appliance!.actions], ['off', ['on']])
  assert.deepEqual(lg.sent, [{ operation: { airConOperationMode: 'POWER_OFF' } }])
})

test('제어: 접수됐지만 상태가 안 바뀌면 결과 모름, 다시 보내지 않는다', async () => {
  let sent = 0
  const { service } = setup({ control: async () => { sent++ } })
  assert.equal((await service.control(await firstId(service), 'off')).result, 'unknown')
  assert.equal(sent, 1)
})

test('제어: 시간 초과·지연·5xx는 실패가 아니라 모름, 한 번만 보낸다', async () => {
  for (const error of [new DOMException('t', 'TimeoutError'), new LgError('2209', 400), new LgError(null, 502), new LgError('9999', 400)]) {
    let sent = 0
    const { service } = setup({ control: async () => { sent++; throw error } })
    assert.equal((await service.control(await firstId(service), 'off')).result, 'unknown', String(error))
    assert.equal(sent, 1)
  }
})

test('제어: 분명한 거절은 실패와 이유', async () => {
  for (const code of ['2301', '1222', '1308', '2302']) {
    const { service } = setup({ control: async () => { throw new LgError(code, 400) } })
    const res = await service.control(await firstId(service), 'off')
    assert.equal(res.result, 'failed', code)
    assert.ok(res.reason)
  }
})

test('제어: 이미 그 상태면 보내지 않는다', async () => {
  const { service, lg } = setup()
  assert.equal((await service.control(await firstId(service), 'on')).result, 'confirmed')
  assert.equal(lg.sent.length, 0)
})

test('제어: 난방 모드 켜기, 열 제품, 없는 가전은 보내지 않는다', async () => {
  const heat = setup()
  heat.lg.power = 'POWER_OFF'
  heat.lg.mode = 'HEAT'
  const a = (await heat.service.list()).appliances![0]
  assert.deepEqual(a.actions, [])
  assert.equal((await heat.service.control(a.id, 'on')).result, 'failed')
  assert.equal(heat.lg.sent.length, 0)

  const oven = setup({}, 'DEVICE_OVEN')
  assert.equal((await oven.service.control(await firstId(oven.service), 'off')).result, 'failed')
  assert.equal(oven.lg.sent.length, 0)

  assert.equal((await heat.service.control('nope', 'on')).result, 'failed')
})

test('제어: 지금 상태를 못 읽으면 보내지 않는다', async () => {
  let fail = false
  let sent = 0
  const { service } = setup({
    state: async () => { if (fail) throw new Error('x'); return { operation: { airConOperationMode: 'POWER_ON' } } },
    control: async () => { sent++ },
  })
  const id = await firstId(service)
  fail = true
  assert.equal((await service.control(id, 'off')).result, 'failed')
  assert.equal(sent, 0)
})

test('제어: 같은 가전에 겹친 명령은 거절한다', async () => {
  const { service, lg } = setup()
  const id = await firstId(service)
  const results = await Promise.all([service.control(id, 'off'), service.control(id, 'off')])
  assert.deepEqual(results.map((r) => r.result), ['confirmed', 'failed'])
  assert.equal(lg.sent.length, 1)
})

test('제어 전에 시작한 읽기가 늦게 끝나도 새 값을 덮지 않는다', async () => {
  let power = 'POWER_ON'
  let hold: Promise<void> | null = null
  const { service, tick } = setup({
    state: async () => {
      const seen = power
      const wait = hold
      hold = null
      await wait
      return { operation: { airConOperationMode: seen } }
    },
    control: async () => { power = 'POWER_OFF' },
  })
  const id = await firstId(service)
  let release = () => {}
  hold = new Promise((r) => { release = r })
  tick(60_000)
  const slow = service.list()
  assert.equal((await service.control(id, 'off')).result, 'confirmed')
  release()
  assert.equal((await slow).appliances![0].power, 'off')
})
