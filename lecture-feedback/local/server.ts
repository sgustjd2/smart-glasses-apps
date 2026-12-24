// 노트북 서버를 켜고 끈다. 와이파이용과 노트북 전용을 따로 연다.
import { randomBytes } from 'node:crypto'
import type { Server } from 'node:http'
import { type Address, listAddresses, pickAddress } from './address.ts'
import { type ClassState, createAdmin } from './admin.ts'
import { createClassroom } from './classroom.ts'
import { closeServer, listen } from './http.ts'
import { createLan } from './lan.ts'

const HOURS_12 = 12 * 60 * 60_000

type Options = {
  dist: string
  lanPort: number
  adminPort: number
  firewallOn?: boolean
  isAwake?(): boolean
  ttlMs?: number
  addresses?(): Address[]
  /** 강의 중에 쓰던 주소가 사라졌을 때 다른 주소로 옮기기 전에 기다리는 시간 */
  graceMs?: number
  /** 시험용 */
  isOwn?(ip: string): boolean
}

export async function startLaptop({ dist, lanPort, adminPort, firewallOn = false, isAwake = () => false, ttlMs = HOURS_12, addresses = listAddresses, graceMs = 15_000, isOwn }: Options) {
  const key = randomBytes(16).toString('hex')
  const classroom = createClassroom(ttlMs)
  let phoneAt: number | null = null
  let lan: Server | null = null
  let ip: string | null = null
  let port = lanPort
  /** 강의방을 열었을 때의 주소 */
  let roomOrigin: string | null = null

  const { createLanServer, resetLimits, dropAll } = createLan({ dist, key, classroom, isOwn, onPhone: () => { phoneAt = Date.now() } })
  const origin = () => (lan ? `http://${ip}:${port}` : null)

  async function useAddress(next: string | null): Promise<void> {
    if (next === ip && lan) return
    if (lan) {
      const old = lan
      lan = null
      dropAll()
      await closeServer(old)
    }
    ip = next
    phoneAt = null
    if (!next) return
    const server = createLanServer()
    // 같은 번호를 먼저 써야 와이파이가 잠깐 끊겼다 돌아와도 QR이 그대로다.
    port = await listen(server, next, port, 10)
    lan = server
  }
  // 주소를 바꾸는 일이 겹치지 않게 한 줄로 세운다.
  let queue: Promise<unknown> = Promise.resolve()
  function change(pick: () => string | null): Promise<void> {
    const run = queue.then(() => useAddress(pick()))
    queue = run.catch(() => {})
    return run
  }

  /** 쓰기로 한 주소. 와이파이가 끊겨 지금은 없을 수도 있다 */
  let wanted: string | null = null
  let missingSince = 0
  function findAddress(): string | null {
    const next = pickAddress(addresses(), wanted)
    if (next !== wanted && wanted && classroom.info().code) {
      // 유선과 와이파이를 함께 쓰는 컴퓨터에서 와이파이가 잠깐 끊겼다고 모두 QR을 다시 찍게 하지 않는다.
      missingSince ||= Date.now()
      if (Date.now() - missingSince < graceMs) return null
    }
    missingSince = 0
    wanted = next ?? wanted
    return next
  }

  const classState = (): ClassState => {
    const { code } = classroom.info()
    const base = origin()
    return { app: 'lecture-feedback', code, studentUrl: base && code && `${base}/#${code}` }
  }
  const admin = createAdmin({
    dist,
    classState,
    teacherState() {
      const { hosts, students } = classroom.info()
      const base = origin()
      return {
        ...classState(), appUrl: base && `${base}/t/${key}/`, ip: lan && ip, addresses: addresses(),
        moved: roomOrigin !== null && base !== null && base !== roomOrigin, hosts, students, phoneAt, firewallOn,
        awake: isAwake(), windows: process.platform === 'win32',
      }
    },
    async choose(next) {
      if (!addresses().some((a) => a.ip === next && a.kind !== 'public')) return false
      await change(() => (wanted = next))
      return true
    },
  })

  const adminUrl = `http://127.0.0.1:${await listen(admin, '127.0.0.1', adminPort, adminPort ? 10 : 1)}`
  // 와이파이에 못 붙어도 켜 둔다. 강사 화면이 이유를 알려 주고, 아래에서 계속 다시 해 본다.
  const checkAddress = () => change(findAddress).catch(() => {})
  await checkAddress()

  const timers = [
    setInterval(() => {
      classroom.tick()
      roomOrigin = classroom.info().code ? roomOrigin ?? origin() : null
    }, 1000),
    setInterval(checkAddress, 3000),
    setInterval(classroom.sweep, 30_000),
    setInterval(resetLimits, 60_000),
  ]
  return {
    adminUrl,
    key,
    origin,
    checkAddress,
    async stop() {
      timers.forEach(clearInterval)
      await queue
      classroom.end()
      // 닫혔다는 메시지가 폰에 나갈 틈을 준다.
      await new Promise((r) => setTimeout(r, 200))
      dropAll()
      await Promise.all([admin, lan].map((server) => server && closeServer(server)))
    },
  }
}
