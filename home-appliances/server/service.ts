// 가전 목록, 상태 캐시, 켜기·끄기. LG 호출 횟수를 줄이고, 확인한 것만 성공으로 답한다.
import { createHash } from 'node:crypto'
import type { Appliance, ControlResponse, LgProblem, ListResponse, Power } from '../src/protocol.ts'
import { controlPayload, kindName, readState, type Reading, writableActions } from './appliance.ts'
import { type LgApi, type LgDevice, LgError } from './lg.ts'

const LIST_TTL_MS = 10 * 60_000
const STATE_TTL_MS = 30_000
/** LG가 호출 한도 수치를 공개하지 않아 넉넉히 쉰다 */
const LIMIT_PAUSE_MS = 10 * 60_000
/** 제어 뒤 상태를 다시 읽기 전에 기다리는 시간 */
const CONFIRM_WAITS_MS = [1_500, 3_000, 4_000]

const LIMIT_CODE = '1306'
const OFFLINE_CODE = '1222'
const AUTH_CODES = ['1103', '1218', '1302']

const REASONS: Record<string, string> = {
  1222: '가전이 LG 서버와 끊겨 있습니다',
  1306: 'LG 호출 한도를 넘었습니다',
  1308: '이 토큰에는 제어 권한이 없습니다',
  2301: '가전에서 원격 제어를 켜야 합니다',
  2302: '지금 상태에서는 할 수 없습니다',
  2303: '가전에 오류가 있습니다',
  2304: '가전이 꺼져 있습니다',
  2305: '지금 모드에서는 할 수 없습니다',
}

/** 실행되지 않은 것이 분명한 거절. 나머지는 모두 "모름"으로 다룬다 */
function isRejected(error: unknown): error is LgError {
  if (!(error instanceof LgError) || error.status >= 500) return false
  if (error.code === null) return [401, 403, 429].includes(error.status)
  return /^(1\d{3}|230[1-5]|220[12357])$/.test(error.code)
}

function problemOf(error: unknown): LgProblem {
  if (error instanceof LgError) {
    if (error.code === LIMIT_CODE || error.status === 429) return 'lg-limit'
    if (AUTH_CODES.includes(error.code ?? '') || error.status === 401) return 'lg-auth'
  }
  return 'lg-down'
}

type Entry = {
  id: string
  deviceId: string
  type: string
  name: string
  writable?: Power[]
  reading: Reading | null
  /** reading을 받은 시각 */
  readAt: number | null
  /** 마지막으로 읽기를 시도한 시각과 결과 */
  triedAt: number
  link: Appliance['link']
  problem: LgProblem | null
  busy: boolean
  /** 읽기 순서. 먼저 시작한 읽기가 늦게 끝나면 버린다 */
  started: number
  finished: number
}

type Clock = { now(): number; sleep(ms: number): Promise<void> }
const realClock: Clock = { now: Date.now, sleep: (ms) => new Promise((r) => setTimeout(r, ms)) }

export function createService(lg: LgApi, clock: Clock = realClock) {
  let entries = new Map<string, Entry>()
  let listedAt = -Infinity
  let pausedUntil = -Infinity
  let listing: Promise<ListResponse> | null = null

  async function call<T>(run: () => Promise<T>): Promise<T> {
    if (clock.now() < pausedUntil) throw new LgError(LIMIT_CODE, 429)
    try {
      return await run()
    } catch (error) {
      if (problemOf(error) === 'lg-limit') pausedUntil = clock.now() + LIMIT_PAUSE_MS
      throw error
    }
  }

  function toEntry({ deviceId, deviceInfo }: LgDevice): Entry {
    const id = createHash('sha256').update(deviceId).digest('hex').slice(0, 16)
    const type = deviceInfo?.deviceType ?? ''
    const name = deviceInfo?.alias?.replace(/\s+/g, ' ').trim() || kindName(type)
    const old = entries.get(id)
    if (old) return Object.assign(old, { name })
    return {
      id, deviceId, type, name,
      reading: null, readAt: null, triedAt: -Infinity, link: 'error', problem: null, busy: false,
      started: 0, finished: 0,
    }
  }

  async function read(e: Entry): Promise<void> {
    const order = ++e.started
    const isLate = () => order < e.finished
    try {
      const state = await call(() => lg.state(e.deviceId))
      if (isLate()) return
      e.reading = readState(e.type, state)
      e.readAt = clock.now()
      e.link = 'ok'
      e.problem = null
    } catch (error) {
      if (isLate()) return
      const offline = error instanceof LgError && error.code === OFFLINE_CODE
      e.link = offline ? 'offline' : 'error'
      e.problem = offline ? null : problemOf(error)
    }
    e.finished = order
    e.triedAt = clock.now()
  }

  async function loadProfile(e: Entry): Promise<void> {
    // 허용 목록에 없는 가전은 프로필을 읽을 필요가 없다.
    if (e.writable || !controlPayload(e.type, 'off')) return
    try {
      const profile = await call(() => lg.profile(e.deviceId))
      e.writable = writableActions(e.type, profile)
    } catch {
      // 프로필을 모르면 제어를 내주지 않는다. 다음 조회 때 다시 읽는다.
    }
  }

  function view(e: Entry): Appliance {
    const { power = null, summary = '', heating = false } = e.reading ?? {}
    const next: Power | null = power && (power === 'on' ? 'off' : 'on')
    const allowed = e.link === 'ok' && next && e.writable?.includes(next) && !(next === 'on' && heating)
    return {
      id: e.id, name: e.name, link: e.link, power, summary,
      ageMs: e.readAt === null ? null : clock.now() - e.readAt,
      actions: allowed ? [next] : [],
    }
  }

  async function load(): Promise<ListResponse> {
    let problem: LgProblem | null = null
    if (clock.now() - listedAt >= LIST_TTL_MS) {
      try {
        const devices = await call(() => lg.devices())
        entries = new Map(devices.map(toEntry).map((e) => [e.id, e]))
        listedAt = clock.now()
      } catch (error) {
        problem = problemOf(error)
        if (listedAt === -Infinity) return { appliances: null, problem }
      }
    }
    const all = [...entries.values()]
    await Promise.all(all.map(async (e) => {
      // 제어 중인 가전은 제어 쪽에서 읽는다. 늦게 도착한 옛 값이 새 값을 덮지 않게 한다.
      if (e.busy || clock.now() - e.triedAt < STATE_TTL_MS) return
      await read(e)
      if (e.link === 'ok') await loadProfile(e)
    }))
    return { appliances: all.map(view), problem: problem ?? all.find((e) => e.problem)?.problem ?? null }
  }

  async function run(e: Entry, action: Power): Promise<ControlResponse> {
    const answer = (result: ControlResponse['result'], reason = ''): ControlResponse => ({ result, reason, appliance: view(e) })
    const reached = () => e.link === 'ok' && e.reading?.power === action

    await read(e)
    if (e.link === 'offline') return answer('failed', REASONS[OFFLINE_CODE])
    if (e.link !== 'ok') return answer('failed', '지금 상태를 읽지 못해 보내지 않았습니다')
    if (reached()) return answer('confirmed', action === 'on' ? '이미 켜져 있습니다' : '이미 꺼져 있습니다')
    if (action === 'on' && e.reading?.heating) return answer('failed', '난방 모드라 켜지 않았습니다')
    await loadProfile(e)
    if (!e.writable?.includes(action)) return answer('failed', '이 가전은 제어할 수 없습니다')

    try {
      // 명령은 한 번만 보낸다. 실패해도 자동으로 다시 보내지 않는다.
      await call(() => lg.control(e.deviceId, controlPayload(e.type, action)!))
    } catch (error) {
      if (isRejected(error)) {
        await read(e)
        return reached() ? answer('confirmed') : answer('failed', REASONS[error.code ?? ''] ?? 'LG가 명령을 거절했습니다')
      }
    }
    for (const ms of CONFIRM_WAITS_MS) {
      await clock.sleep(ms)
      await read(e)
      if (reached()) return answer('confirmed')
    }
    return answer('unknown', '가전을 직접 확인하세요')
  }

  return {
    /** 동시에 들어온 조회는 한 번만 LG에 묻는다 */
    list(): Promise<ListResponse> {
      listing ??= load().finally(() => { listing = null })
      return listing
    },
    async control(id: string, action: Power): Promise<ControlResponse> {
      const e = entries.get(id)
      const refuse = (reason: string): ControlResponse => ({ result: 'failed', reason, appliance: e ? view(e) : null })
      if (!e) return refuse('목록을 새로 읽어 주세요')
      if (!controlPayload(e.type, action)) return refuse('상태만 볼 수 있는 가전입니다')
      if (e.busy) return refuse('앞선 명령을 처리하고 있습니다')
      e.busy = true
      try {
        return await run(e, action)
      } finally {
        e.busy = false
      }
    },
  }
}

export type Service = ReturnType<typeof createService>
